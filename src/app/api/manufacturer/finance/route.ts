import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  integrationEvents,
  paymentMilestones,
  paymentRequests,
  purchaseOrders,
  supplierInvoices,
} from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";

const invoiceSchema = z.object({
  type: z.literal("invoice"),
  orderId: z.string().min(1),
  milestoneId: z.string().optional(),
  invoiceNo: z.string().trim().min(3, "Fatura numarası zorunludur."),
  invoiceDate: z.string().min(8),
  dueDate: z.string().min(8),
  amount: z.coerce.number().positive("Tutar 0'dan büyük olmalıdır."),
  currency: z.enum(["USD", "EUR", "TRY"]).default("USD"),
  paymentTerms: z.string().trim().default(""),
  notes: z.string().trim().default(""),
});

const payReqSchema = z.object({
  type: z.literal("payment_request"),
  invoiceId: z.string().min(1),
  note: z.string().trim().default(""),
});

// STRICT RBAC: Production Manager & Warehouse/Quality/Logistics receive HTTP 403 here!
export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "finance:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [orders, milestones, invoices, requests] = await Promise.all([
    db.select({
      id: purchaseOrders.id,
      poNumber: purchaseOrders.poNumber,
      productName: purchaseOrders.productName,
      unitPurchasePrice: purchaseOrders.unitPurchasePrice,
      totalContractAmount: purchaseOrders.totalContractAmount,
      currency: purchaseOrders.currency,
      paymentTerms: purchaseOrders.paymentTerms,
      status: purchaseOrders.status,
    }).from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)),
    db.select().from(paymentMilestones).where(eq(paymentMilestones.organizationId, orgId)).orderBy(paymentMilestones.poNumber, paymentMilestones.milestoneOrder),
    db.select().from(supplierInvoices).where(eq(supplierInvoices.organizationId, orgId)).orderBy(desc(supplierInvoices.invoiceDate)),
    db.select().from(paymentRequests).where(eq(paymentRequests.organizationId, orgId)).orderBy(desc(paymentRequests.createdAt)),
  ]);

  const totalContract = orders.reduce((s, o) => s + o.totalContractAmount, 0);
  const totalInvoiced = invoices.reduce((s, i) => s + i.amount, 0);
  const totalPaid = invoices.reduce((s, i) => s + i.paidAmount, 0);
  const totalPending = Math.max(0, totalInvoiced - totalPaid);

  return NextResponse.json({
    orders,
    milestones,
    invoices,
    paymentRequests: requests,
    summary: {
      totalContract,
      totalInvoiced,
      totalPaid,
      totalPending,
      earnedMilestones: milestones.filter((m) => m.status === "hak_edildi").length,
    },
    notice: "Ödeme onayı ve banka transferi yalnızca EXIMERA merkezi yetkili birimlerince gerçekleştirilir. Üretici faturasını tek muhatap olarak EXIMERA SUPPLY CHAIN A.Ş.'ye düzenler.",
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "finance:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);

  if (body?.type === "payment_request") {
    const parsed = payReqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Fatura seçimi zorunludur." }, { status: 400 });
    }
    const [inv] = await db
      .select()
      .from(supplierInvoices)
      .where(and(eq(supplierInvoices.id, parsed.data.invoiceId), eq(supplierInvoices.organizationId, auth.organizationId)))
      .limit(1);
    if (!inv) return NextResponse.json({ error: "Fatura bulunamadı." }, { status: 404 });

    const remaining = Math.max(0, inv.amount - inv.paidAmount);
    if (remaining <= 0) {
      return NextResponse.json({ error: "Bu fatura tamamen ödenmiş." }, { status: 400 });
    }

    const id = generateId("preq");
    await db.insert(paymentRequests).values({
      id,
      organizationId: auth.organizationId,
      invoiceId: inv.id,
      poNumber: inv.poNumber,
      requestedAmount: remaining,
      currency: inv.currency,
      note: parsed.data.note,
      status: "eximera_onayinda",
      requestedBy: auth.fullName,
    });

    if (inv.milestoneId) {
      await db
        .update(paymentMilestones)
        .set({ status: "talep_edildi" })
        .where(and(eq(paymentMilestones.id, inv.milestoneId), eq(paymentMilestones.organizationId, auth.organizationId)));
    }

    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "PAYMENT_REQUEST_CREATED",
      entityType: "supplier_invoice",
      entityId: inv.invoiceNo,
      ipAddress: getClientIp(req),
      details: { requestedAmount: remaining, currency: inv.currency },
    });

    return NextResponse.json({ ok: true, id }, { status: 201 });
  }

  const parsed = invoiceSchema.safeParse({ ...body, type: "invoice" });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Fatura bilgileri hatalı." }, { status: 400 });
  }
  const d = parsed.data;

  const [order] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, d.orderId), eq(purchaseOrders.organizationId, auth.organizationId)))
    .limit(1);
  if (!order) return NextResponse.json({ error: "Sipariş bulunamadı." }, { status: 404 });

  const id = generateId("inv");
  await db.insert(supplierInvoices).values({
    id,
    organizationId: auth.organizationId,
    orderId: order.id,
    milestoneId: d.milestoneId || null,
    poNumber: order.poNumber,
    invoiceNo: d.invoiceNo,
    invoiceDate: d.invoiceDate,
    dueDate: d.dueDate,
    amount: d.amount,
    paidAmount: 0,
    currency: d.currency,
    paymentTerms: d.paymentTerms || order.paymentTerms,
    status: "inceleniyor",
    notes: d.notes,
    createdBy: auth.fullName,
  });

  await db.insert(integrationEvents).values({
    id: generateId("ie"),
    organizationId: auth.organizationId,
    sourceSystem: "MANUFACTURER_PORTAL",
    targetSystem: "EXIMERA_CORE",
    eventType: "INVOICE_SUBMITTED",
    orderReference: order.poNumber,
    idempotencyKey: `idem-inv-${d.invoiceNo}-${Date.now()}`,
    payloadVersion: "1.0",
    status: "basarili",
    payloadSummary: { invoiceNo: d.invoiceNo, poNumber: order.poNumber, amount: d.amount, currency: d.currency },
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "INVOICE_SUBMITTED",
    entityType: "supplier_invoice",
    entityId: d.invoiceNo,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true, id }, { status: 201 });
}
