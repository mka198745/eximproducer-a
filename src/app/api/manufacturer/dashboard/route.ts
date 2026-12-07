import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  aiAlerts,
  factoryAudits,
  factoryProductionLines,
  manufacturerDocuments,
  nonConformityReports,
  notifications,
  orderDocuments,
  packagingPlans,
  paymentMilestones,
  performanceCriteria,
  performanceScores,
  products,
  purchaseOrders,
  qualityInspections,
  rfqs,
  sampleRecords,
  supplierInvoices,
  supplierQuotes,
  tasks,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { daysUntil } from "@/lib/manufacturer-db/adapter";
import { hasPermission } from "@/lib/security/rbac";

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "dashboard:read");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const orgId = auth.organizationId;
  const canFinance = hasPermission(auth.permissions, "finance:read");

  const [
    docs,
    prodRows,
    rfqRows,
    quoteRows,
    poRows,
    sampleRows,
    ncrRows,
    qcRows,
    pkgRows,
    oDocRows,
    lineRows,
    taskRows,
    notifRows,
    alertRows,
    auditRows,
    perfCritRows,
    perfScoreRows,
    invoiceRows,
    milestoneRows,
  ] = await Promise.all([
    db.select().from(manufacturerDocuments).where(eq(manufacturerDocuments.organizationId, orgId)),
    db.select().from(products).where(eq(products.organizationId, orgId)),
    db.select().from(rfqs).where(eq(rfqs.organizationId, orgId)),
    db.select().from(supplierQuotes).where(eq(supplierQuotes.organizationId, orgId)),
    db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)).orderBy(purchaseOrders.confirmedDeliveryDate),
    db.select().from(sampleRecords).where(eq(sampleRecords.organizationId, orgId)),
    db.select().from(nonConformityReports).where(eq(nonConformityReports.organizationId, orgId)),
    db.select().from(qualityInspections).where(eq(qualityInspections.organizationId, orgId)),
    db.select().from(packagingPlans).where(eq(packagingPlans.organizationId, orgId)),
    db.select().from(orderDocuments).where(eq(orderDocuments.organizationId, orgId)),
    db.select().from(factoryProductionLines).where(eq(factoryProductionLines.organizationId, orgId)),
    db.select().from(tasks).where(eq(tasks.organizationId, orgId)).orderBy(tasks.dueDate),
    db.select().from(notifications).where(eq(notifications.organizationId, orgId)).orderBy(desc(notifications.createdAt)).limit(8),
    db.select().from(aiAlerts).where(and(eq(aiAlerts.organizationId, orgId), eq(aiAlerts.status, "aktif"))).orderBy(desc(aiAlerts.createdAt)),
    db.select().from(factoryAudits).where(eq(factoryAudits.organizationId, orgId)).orderBy(desc(factoryAudits.createdAt)).limit(1),
    db.select().from(performanceCriteria).orderBy(performanceCriteria.orderNo),
    db.select().from(performanceScores).where(eq(performanceScores.organizationId, orgId)),
    canFinance ? db.select().from(supplierInvoices).where(eq(supplierInvoices.organizationId, orgId)) : Promise.resolve([]),
    canFinance ? db.select().from(paymentMilestones).where(eq(paymentMilestones.organizationId, orgId)) : Promise.resolve([]),
  ]);

  const missingFirmDocs = docs.filter((d) => d.status === "yuklenmedi" || d.status === "revizyon_istendi").length;
  const expiringCerts = docs.filter((d) => {
    const rem = daysUntil(d.expiryDate);
    return rem !== null && rem <= 60;
  }).length;
  const expiredCerts = docs.filter((d) => {
    const rem = daysUntil(d.expiryDate);
    return d.status === "suresi_doldu" || (rem !== null && rem < 0);
  }).length;

  const activeOrders = poRows.filter((o) => o.status !== "tamamlandi");
  const inProductionOrders = poRows.filter((o) => o.status === "uretimde" || o.status === "gecikmede");
  const delayedOrders = poRows.filter((o) => {
    const rem = daysUntil(o.productionEndDate);
    return o.status === "gecikmede" || (rem !== null && rem < 0 && o.progressPct < 100 && o.status !== "tamamlandi");
  });
  const completedOrders = poRows.filter((o) => o.status === "tamamlandi");

  const pendingSamples = sampleRows.filter((s) => s.status !== "onaylandi" && s.status !== "reddedildi");
  const openNcrs = ncrRows.filter((n) => n.status !== "kapandi");
  const pendingPackaging = pkgRows.filter((p) => p.status !== "tamamlandi");
  const missingOrderDocs = oDocRows.filter((d) => d.status === "bekliyor" || d.status === "revizyon_istendi");

  const totalCap = lineRows.reduce((s, l) => s + l.monthlyCapacity, 0);
  const totalAlloc = lineRows.reduce((s, l) => s + l.allocatedCapacity, 0);
  const capacityUtilPct = totalCap > 0 ? Math.round((totalAlloc / totalCap) * 1000) / 10 : 0;

  const totalChecked = qcRows.reduce((s, i) => s + i.checkedQty, 0);
  const totalAccepted = qcRows.reduce((s, i) => s + i.acceptedQty, 0);
  const qcPassRate = totalChecked > 0 ? Math.round((totalAccepted / totalChecked) * 1000) / 10 : null;

  // Performance weighted score (no synthetic score when missing!)
  const scoreMap = new Map(perfScoreRows.map((s) => [s.criterionCode, s]));
  let wSum = 0;
  let wActive = 0;
  const scorecard = perfCritRows.map((c) => {
    const sc = scoreMap.get(c.code);
    const val = sc && sc.score !== null && sc.sampleSize > 0 ? sc.score : null;
    if (val !== null) {
      wSum += (val / 100) * c.weight;
      wActive += c.weight;
    }
    return { code: c.code, nameTr: c.nameTr, weight: c.weight, score: val, sampleSize: sc?.sampleSize ?? 0 };
  });
  const overallPerfScore = wActive > 0 ? Math.round((wSum / wActive) * 1000) / 10 : null;

  const financeSummary = canFinance
    ? {
        totalContractUsd: poRows.reduce((s, o) => s + o.totalContractAmount, 0),
        totalInvoicedUsd: invoiceRows.reduce((s, i) => s + i.amount, 0),
        totalPaidUsd: invoiceRows.reduce((s, i) => s + i.paidAmount, 0),
        pendingReceivableUsd: invoiceRows.reduce((s, i) => s + Math.max(0, i.amount - i.paidAmount), 0),
        pendingMilestonesCount: milestoneRows.filter((m) => m.status === "hak_edildi" || m.status === "talep_edildi").length,
        upcomingInvoices: invoiceRows
          .filter((i) => i.status !== "odendi")
          .slice(0, 4)
          .map((i) => ({
            id: i.id,
            invoiceNo: i.invoiceNo,
            poNumber: i.poNumber,
            remaining: i.amount - i.paidAmount,
            currency: i.currency,
            dueDate: i.dueDate,
            status: i.status,
          })),
      }
    : null;

  return NextResponse.json({
    organization: {
      code: auth.organizationCode,
      legalName: auth.organizationName,
      tradeBrand: auth.organizationBrand,
      status: auth.organizationStatus,
    },
    role: { code: auth.roleCode, nameTr: auth.roleNameTr },
    kpis: {
      verificationStatus: auth.organizationStatus,
      missingFirmDocs,
      expiringCerts,
      expiredCerts,
      activeProducts: prodRows.filter((p) => p.status === "aktif").length,
      suspendedProducts: prodRows.filter((p) => p.status === "sertifika_askida").length,
      pendingRfqs: rfqRows.filter((r) => r.status === "bekliyor" || r.status === "revizyon_istendi").length,
      preparingRfqs: rfqRows.filter((r) => r.status === "teklif_hazirlaniyor").length,
      acceptedQuotes: quoteRows.filter((q) => q.status === "kabul_edildi").length,
      activeOrders: activeOrders.length,
      inProductionOrders: inProductionOrders.length,
      delayedOrders: delayedOrders.length,
      pendingSamples: pendingSamples.length,
      openNcrs: openNcrs.length,
      pendingPackaging: pendingPackaging.length,
      missingOrderDocs: missingOrderDocs.length,
      pendingPaymentsCount: canFinance ? invoiceRows.filter((i) => i.status !== "odendi").length : null,
      completedOrders: completedOrders.length,
      capacityUtilPct,
      totalCapacityTon: totalCap,
      allocatedCapacityTon: totalAlloc,
      qcPassRate,
      auditScore100: auditRows[0]?.auditorScore100 ?? null,
      overallPerfScore,
    },
    capacityChart: lineRows.map((l) => ({
      name: l.lineCode,
      fullName: l.name,
      dolu: l.allocatedCapacity,
      bos: Math.max(0, l.monthlyCapacity - l.allocatedCapacity),
      kapasite: l.monthlyCapacity,
      pct: l.monthlyCapacity > 0 ? Math.round((l.allocatedCapacity / l.monthlyCapacity) * 100) : 0,
    })),
    orderProgressChart: poRows.slice(0, 6).map((o) => ({
      poNumber: o.poNumber,
      shortCode: o.poNumber.replace("EXM-PO-2025-", "#"),
      productName: o.productName,
      progressPct: o.progressPct,
      status: o.status,
      currentStage: o.currentStage,
      deliveryDate: o.confirmedDeliveryDate,
      quantity: o.quantity,
      unit: o.unit,
      destinationPort: o.destinationPort,
      destinationCountry: o.destinationCountry,
    })),
    upcomingDeliveries: activeOrders.slice(0, 5).map((o) => ({
      id: o.id,
      poNumber: o.poNumber,
      productName: o.productName,
      quantity: o.quantity,
      unit: o.unit,
      destinationCountry: o.destinationCountry,
      destinationPort: o.destinationPort,
      productionEndDate: o.productionEndDate,
      confirmedDeliveryDate: o.confirmedDeliveryDate,
      progressPct: o.progressPct,
      status: o.status,
    })),
    tasks: taskRows.filter((t) => t.status !== "tamamlandi").slice(0, 6),
    notifications: notifRows,
    unreadNotificationCount: notifRows.filter((n) => !n.isRead).length,
    aiAlerts: alertRows.slice(0, 6),
    scorecard,
    financeSummary,
  });
}
