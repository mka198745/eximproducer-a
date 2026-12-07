import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  factoryProductionLines,
  manufacturerDocuments,
  manufacturerFactories,
  nonConformityReports,
  orderDocuments,
  packagingPlans,
  paymentMilestones,
  performanceCriteria,
  performanceScores,
  productionDelays,
  productionUpdates,
  products,
  purchaseOrders,
  qualityInspections,
  rfqs,
  sampleRecords,
  supplierInvoices,
  supplierQuotes,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { daysUntil } from "@/lib/manufacturer-db/adapter";
import { escapeCsvCell } from "@/lib/security/crypto";
import { hasPermission } from "@/lib/security/rbac";

function toCsv(headers: string[], rows: unknown[][]): string {
  const bom = "\uFEFF"; // UTF-8 BOM for clean Turkish character rendering in Excel!
  const lines = [
    headers.map(escapeCsvCell).join(";"),
    ...rows.map((r) => r.map(escapeCsvCell).join(";")),
  ];
  return bom + lines.join("\r\n");
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ type: string }> }
) {
  const guard = await requireAuth(req, "reports:export");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const orgId = auth.organizationId;
  const { type } = await context.params;

  let csv = "";
  let fileSlug = type;

  if (type === "urunler") {
    const rows = await db.select().from(products).where(eq(products.organizationId, orgId));
    csv = toCsv(
      ["Ürün Kodu", "Ürün Adı", "Kategori", "HS Code", "GTİP", "Menşe", "MOQ", "Birim", "Aylık Kapasite", "Termin (Gün)", "Versiyon", "Durum"],
      rows.map((r) => [r.code, r.name, r.categoryNameTr, r.hsCode, r.gtipCode, r.originCountry, r.moq, r.unit, r.monthlyCapacity, r.leadTimeDays, `v${r.currentVersion}`, r.status])
    );
  } else if (type === "kapasite" || type === "kapasite-kullanim") {
    const rows = await db.select().from(factoryProductionLines).where(eq(factoryProductionLines.organizationId, orgId));
    const facs = await db.select().from(manufacturerFactories).where(eq(manufacturerFactories.organizationId, orgId));
    const fMap = new Map(facs.map((f) => [f.id, f.name]));
    csv = toCsv(
      ["Fabrika", "Hat Kodu", "Hat Adı", "Ürün Grubu", "Aylık Kapasite", "Dolu Kapasite", "Boş Kapasite", "Doluluk (%)", "Vardiya", "Durum"],
      rows.map((r) => {
        const pct = r.monthlyCapacity > 0 ? ((r.allocatedCapacity / r.monthlyCapacity) * 100).toFixed(1) : "0";
        return [fMap.get(r.factoryId) ?? r.factoryId, r.lineCode, r.name, r.productGroup, r.monthlyCapacity, r.allocatedCapacity, Math.max(0, r.monthlyCapacity - r.allocatedCapacity), pct, r.shifts, r.status];
      })
    );
  } else if (type === "rfq") {
    const rows = await db.select().from(rfqs).where(eq(rfqs.organizationId, orgId));
    csv = toCsv(
      ["EXM-RFQ Kodu", "Ürün", "Miktar", "Birim", "Hedef Ülke", "Liman", "Incoterms", "Hedef Teslim", "Son Teklif", "Durum"],
      rows.map((r) => [r.rfqCode, r.productName, r.quantity, r.unit, r.destinationCountry, r.destinationPort, r.requestedIncoterm, r.targetDeliveryDate, r.quoteDeadline, r.status])
    );
  } else if (type === "teklifler") {
    const rows = await db.select().from(supplierQuotes).where(eq(supplierQuotes.organizationId, orgId));
    csv = toCsv(
      ["Teklif No", "RFQ Kodu", "Versiyon", "Para Birimi", "Birim Fiyat", "EXW", "FCA", "FOB", "Toplam Tutar", "Termin (Gün)", "Geçerlilik", "Durum"],
      rows.map((r) => [r.quoteNo, r.rfqCode, `v${r.currentVersion}`, r.currency, r.unitPrice, r.exwPrice, r.fcaPrice, r.fobPrice, r.totalAmount, r.leadTimeDays, r.validUntil, r.status])
    );
  } else if (type === "siparisler") {
    const canComm = hasPermission(auth.permissions, "orders:commercial");
    const rows = await db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId));
    csv = toCsv(
      ["EXM-PO No", "Ürün Kodu", "Ürün", "Miktar", "Birim", "Birim Fiyat", "Toplam Bedel", "Para Birimi", "Incoterms", "Liman", "Üretim Bitiş", "Teslim", "İlerleme (%)", "Durum"],
      rows.map((r) => [r.poNumber, r.productCode, r.productName, r.quantity, r.unit, canComm ? r.unitPurchasePrice : "Kısıtlı", canComm ? r.totalContractAmount : "Kısıtlı", r.currency, r.incoterm, `${r.destinationCountry} / ${r.destinationPort}`, r.productionEndDate, r.confirmedDeliveryDate, r.progressPct, r.status])
    );
  } else if (type === "uretim") {
    const rows = await db.select().from(productionUpdates).where(eq(productionUpdates.organizationId, orgId));
    csv = toCsv(
      ["EXM-PO No", "Aşama", "Tamamlanma (%)", "Üretilen", "Kalan", "Birim", "Planlanan Bitiş", "Güncelleyen", "Not"],
      rows.map((r) => [r.poNumber, r.stageNameTr, r.completionPct, r.producedQty, r.remainingQty, r.unit, r.plannedEnd, r.updatedBy, r.note])
    );
  } else if (type === "gecikmeler") {
    const rows = await db.select().from(productionDelays).where(eq(productionDelays.organizationId, orgId));
    csv = toCsv(
      ["EXM-PO No", "İlk Bitiş", "Tahmini Yeni Bitiş", "Gecikme (Gün)", "Kategori", "Açıklama", "Alternatif Plan", "Durum"],
      rows.map((r) => [r.poNumber, r.originalEndDate, r.estimatedNewEndDate, r.delayDays, r.reasonCategory, r.reasonDetail, r.alternativePlan, r.status])
    );
  } else if (type === "numuneler") {
    const rows = await db.select().from(sampleRecords).where(eq(sampleRecords.organizationId, orgId));
    csv = toCsv(
      ["Numune Kodu", "EXM-PO", "Ürün", "Versiyon", "Planlanan Tarih", "Gönderim", "Kargo", "Takip No", "Durum"],
      rows.map((r) => [r.sampleCode, r.poNumber, r.productName, `v${r.sampleVersionNo}`, r.plannedReadyDate, r.sentDate, r.courierName, r.trackingNo, r.status])
    );
  } else if (type === "kalite") {
    const rows = await db.select().from(qualityInspections).where(eq(qualityInspections.organizationId, orgId));
    csv = toCsv(
      ["Kontrol No", "EXM-PO", "Tür", "Tarih", "Lot No", "Kontrol Edilen", "Kabul", "Red", "Sonuç", "Kontrol Eden"],
      rows.map((r) => [r.inspectionNo, r.poNumber, r.inspectionType, r.inspectionDate, r.lotNumber, r.checkedQty, r.acceptedQty, r.rejectedQty, r.result, r.inspectorName])
    );
  } else if (type === "ncr") {
    const rows = await db.select().from(nonConformityReports).where(eq(nonConformityReports.organizationId, orgId));
    csv = toCsv(
      ["NCR No", "EXM-PO", "Lot", "Önem", "Kategori", "Açıklama", "Kök Neden", "Düzeltici Faaliyet", "Sorumlu", "Termin", "Durum"],
      rows.map((r) => [r.ncrNumber, r.poNumber, r.lotNumber, r.severity, r.defectCategory, r.description, r.rootCause, r.correctiveAction, r.ownerName, r.dueDate, r.status])
    );
  } else if (type === "paketleme") {
    const rows = await db.select().from(packagingPlans).where(eq(packagingPlans.organizationId, orgId));
    csv = toCsv(
      ["EXM-PO", "Ürün Kodu", "Ambalaj", "Koli", "Palet", "Net (kg)", "Brüt (kg)", "CBM", "Lot", "Etiket Onaylı", "Durum"],
      rows.map((r) => [r.poNumber, r.productCode, r.packagingType, r.cartonCount, r.palletCount, r.netWeightKg, r.grossWeightKg, r.totalCbm, r.lotNumber, r.eximeraLabelApproved ? "Evet" : "Hayır", r.status])
    );
  } else if (type === "evraklar") {
    const rows = await db.select().from(orderDocuments).where(eq(orderDocuments.organizationId, orgId));
    csv = toCsv(
      ["EXM-PO", "Belge Türü", "Zorunlu", "Belge No", "Versiyon", "OCR Doğrulandı", "Son Tarih", "Durum"],
      rows.map((r) => [r.poNumber, r.docType, r.isMandatory ? "Evet" : "Hayır", r.documentNo, `v${r.versionNo}`, r.ocrHumanVerified ? "Evet" : "Hayır", r.dueDate, r.status])
    );
  } else if (type === "sertifikalar") {
    const rows = await db.select().from(manufacturerDocuments).where(eq(manufacturerDocuments.organizationId, orgId));
    csv = toCsv(
      ["Başlık", "Kategori", "Kapsam", "Belge No", "Kurum", "Geçerlilik", "Kalan Gün", "Versiyon", "Durum"],
      rows.map((r) => [r.title, r.categoryNameTr, r.scope, r.documentNo, r.issuer, r.expiryDate, daysUntil(r.expiryDate) ?? "Süresiz", `v${r.currentVersion}`, r.status])
    );
  } else if (type === "performans" || type === "performans-skoru") {
    const [criteria, scores] = await Promise.all([
      db.select().from(performanceCriteria).orderBy(performanceCriteria.orderNo),
      db.select().from(performanceScores).where(eq(performanceScores.organizationId, orgId)),
    ]);
    const scoreMap = new Map(scores.map((s) => [s.criterionCode, s]));
    let weighted = 0;
    let weightWithData = 0;
    const rows = criteria.map((c) => {
      const sc = scoreMap.get(c.code);
      // Bölüm 22: yeterli veri yoksa varsayımsal puan üretilmez.
      const hasData = Boolean(sc && sc.score !== null && sc.sampleSize > 0);
      const score = hasData ? Number(sc!.score) : null;
      if (hasData && score !== null) {
        weighted += (score * c.weight) / 100;
        weightWithData += c.weight;
      }
      return [
        c.code,
        c.nameTr,
        c.weight,
        score === null ? "Veri Yok" : score,
        sc?.sampleSize ?? 0,
        sc?.period ?? "-",
        sc?.note ?? "",
      ];
    });
    const totalScore = weightWithData > 0 ? Math.round(weighted * 10) / 10 : "Veri Yok";
    csv = toCsv(
      ["Kriter Kodu", "Kriter", "Ağırlık (%)", "Puan", "Örneklem", "Dönem", "Not"],
      [...rows, ["TOPLAM", "Ağırlıklı Performans Skoru", 100, totalScore, "", "", weightWithData > 0 ? `Veri kapsamı: %${weightWithData}` : "Yeterli veri yok"]]
    );
    fileSlug = "performans-skoru";
  } else if (type === "hakedis") {
    if (!hasPermission(auth.permissions, "finance:read")) {
      return NextResponse.json({ error: "Finans raporu indirme yetkiniz yok." }, { status: 403 });
    }
    const [ms, invs] = await Promise.all([
      db.select().from(paymentMilestones).where(eq(paymentMilestones.organizationId, orgId)),
      db.select().from(supplierInvoices).where(eq(supplierInvoices.organizationId, orgId)),
    ]);
    csv = toCsv(
      ["Tür", "EXM-PO", "Referans / Aşama", "Oran (%)", "Tutar", "Ödenen", "Para Birimi", "Vade", "Ödeme Ref", "Durum"],
      [
        ...ms.map((m) => ["Hakediş", m.poNumber, m.titleTr, m.percentage, m.amount, m.status === "odendi" ? m.amount : 0, m.currency, m.dueDate, m.paymentReference, m.status]),
        ...invs.map((i) => ["Fatura", i.poNumber, i.invoiceNo, "", i.amount, i.paidAmount, i.currency, i.dueDate, i.paymentReference, i.status]),
      ]
    );
    fileSlug = "hakedis-ve-faturalar";
  } else {
    return NextResponse.json({ error: "Geçersiz rapor türü." }, { status: 404 });
  }

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="eximera-${fileSlug}-${auth.organizationCode}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
