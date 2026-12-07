import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { integrationEvents, quoteVersions, rfqs, supplierQuotes } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";

const createQuoteSchema = z.object({
  rfqId: z.string().min(1),
  currency: z.enum(["USD", "EUR", "TRY"]).default("USD"),
  unitPrice: z.coerce.number().positive("Birim fiyat 0'dan büyük olmalıdır."),
  exwPrice: z.coerce.number().min(0).nullable().optional(),
  fcaPrice: z.coerce.number().min(0).nullable().optional(),
  fobPrice: z.coerce.number().min(0).nullable().optional(),
  otherIncoterm: z.string().trim().optional().default(""),
  otherIncotermPrice: z.coerce.number().min(0).nullable().optional(),
  moq: z.coerce.number().positive(),
  leadTimeDays: z.coerce.number().int().min(1),
  sampleCost: z.coerce.number().min(0).default(0),
  packagingCost: z.coerce.number().min(0).default(0),
  paymentTerms: z.string().trim().min(3, "Ödeme koşulları zorunludur."),
  validUntil: z.string().trim().min(8, "Geçerlilik tarihi zorunludur."),
  technicalExceptions: z.string().trim().optional().default(""),
  notes: z.string().trim().optional().default(""),
});

const reviseQuoteSchema = z.object({
  quoteId: z.string().min(1),
  unitPrice: z.coerce.number().positive(),
  exwPrice: z.coerce.number().min(0).nullable().optional(),
  fcaPrice: z.coerce.number().min(0).nullable().optional(),
  fobPrice: z.coerce.number().min(0).nullable().optional(),
  leadTimeDays: z.coerce.number().int().min(1),
  paymentTerms: z.string().trim().min(3),
  validUntil: z.string().trim().min(8),
  changeReason: z.string().trim().min(3, "Revizyon açıklaması zorunludur."),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "quotes:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  // Strictly returns ONLY this manufacturer's own quotes!
  const [quotes, versions] = await Promise.all([
    db.select().from(supplierQuotes).where(eq(supplierQuotes.organizationId, orgId)).orderBy(desc(supplierQuotes.updatedAt)),
    db.select().from(quoteVersions).where(eq(quoteVersions.organizationId, orgId)).orderBy(desc(quoteVersions.versionNo)),
  ]);

  const vMap = new Map<string, typeof versions>();
  for (const v of versions) {
    const arr = vMap.get(v.quoteId) ?? [];
    arr.push(v);
    vMap.set(v.quoteId, arr);
  }

  return NextResponse.json({
    quotes: quotes.map((q) => ({ ...q, versions: vMap.get(q.id) ?? [] })),
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "quotes:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = createQuoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Teklif alanları hatalı." }, { status: 400 });
  }

  const d = parsed.data;
  const [rfq] = await db
    .select()
    .from(rfqs)
    .where(and(eq(rfqs.id, d.rfqId), eq(rfqs.organizationId, auth.organizationId)))
    .limit(1);

  if (!rfq) {
    return NextResponse.json({ error: "RFQ organizasyonunuza atanmış değil." }, { status: 404 });
  }

  const quoteId = generateId("qt");
  const quoteNo = `QT-${new Date().getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const totalAmount = Math.round((d.unitPrice * rfq.quantity + d.packagingCost) * 100) / 100;

  await db.insert(supplierQuotes).values({
    id: quoteId,
    organizationId: auth.organizationId,
    rfqId: rfq.id,
    rfqCode: rfq.rfqCode,
    quoteNo,
    currentVersion: 1,
    currency: d.currency,
    unitPrice: d.unitPrice,
    exwPrice: d.exwPrice ?? null,
    fcaPrice: d.fcaPrice ?? null,
    fobPrice: d.fobPrice ?? null,
    otherIncoterm: d.otherIncoterm,
    otherIncotermPrice: d.otherIncotermPrice ?? null,
    totalAmount,
    moq: d.moq,
    leadTimeDays: d.leadTimeDays,
    sampleCost: d.sampleCost,
    packagingCost: d.packagingCost,
    paymentTerms: d.paymentTerms,
    validUntil: d.validUntil,
    technicalExceptions: d.technicalExceptions,
    notes: d.notes,
    status: "inceleniyor",
    submittedBy: auth.fullName,
  });

  await db.insert(quoteVersions).values({
    id: generateId("qv"),
    organizationId: auth.organizationId,
    quoteId,
    versionNo: 1,
    unitPrice: d.unitPrice,
    exwPrice: d.exwPrice ?? null,
    fcaPrice: d.fcaPrice ?? null,
    fobPrice: d.fobPrice ?? null,
    totalAmount,
    leadTimeDays: d.leadTimeDays,
    paymentTerms: d.paymentTerms,
    validUntil: d.validUntil,
    changeReason: "İlk teklif gönderildi",
    createdBy: auth.fullName,
  });

  await db
    .update(rfqs)
    .set({ status: "teklif_verildi", updatedAt: new Date() })
    .where(eq(rfqs.id, rfq.id));

  await db.insert(integrationEvents).values({
    id: generateId("ie"),
    organizationId: auth.organizationId,
    sourceSystem: "MANUFACTURER_PORTAL",
    targetSystem: "EXIMERA_CORE",
    eventType: "QUOTE_SUBMITTED",
    orderReference: rfq.rfqCode,
    idempotencyKey: `idem-quote-${quoteNo}-v1`,
    payloadVersion: "1.0",
    status: "basarili",
    payloadSummary: { quoteNo, rfqCode: rfq.rfqCode, unitPrice: d.unitPrice, totalAmount, currency: d.currency },
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "QUOTE_SUBMITTED",
    entityType: "supplier_quote",
    entityId: quoteId,
    ipAddress: getClientIp(req),
    details: { quoteNo, rfqCode: rfq.rfqCode, totalAmount },
  });

  return NextResponse.json({ ok: true, id: quoteId, quoteNo }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "quotes:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = reviseQuoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Revizyon alanları eksik." }, { status: 400 });
  }

  const d = parsed.data;
  const [existing] = await db
    .select()
    .from(supplierQuotes)
    .where(and(eq(supplierQuotes.id, d.quoteId), eq(supplierQuotes.organizationId, auth.organizationId)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Teklif bulunamadı." }, { status: 404 });
  }

  const [rfq] = await db.select().from(rfqs).where(eq(rfqs.id, existing.rfqId)).limit(1);
  const qty = rfq?.quantity ?? 1;
  const nextVer = existing.currentVersion + 1;
  const totalAmount = Math.round((d.unitPrice * qty + existing.packagingCost) * 100) / 100;

  await db
    .update(supplierQuotes)
    .set({
      currentVersion: nextVer,
      unitPrice: d.unitPrice,
      exwPrice: d.exwPrice ?? existing.exwPrice,
      fcaPrice: d.fcaPrice ?? existing.fcaPrice,
      fobPrice: d.fobPrice ?? existing.fobPrice,
      totalAmount,
      leadTimeDays: d.leadTimeDays,
      paymentTerms: d.paymentTerms,
      validUntil: d.validUntil,
      status: "inceleniyor",
      updatedAt: new Date(),
    })
    .where(eq(supplierQuotes.id, existing.id));

  await db.insert(quoteVersions).values({
    id: generateId("qv"),
    organizationId: auth.organizationId,
    quoteId: existing.id,
    versionNo: nextVer,
    unitPrice: d.unitPrice,
    exwPrice: d.exwPrice ?? existing.exwPrice,
    fcaPrice: d.fcaPrice ?? existing.fcaPrice,
    fobPrice: d.fobPrice ?? existing.fobPrice,
    totalAmount,
    leadTimeDays: d.leadTimeDays,
    paymentTerms: d.paymentTerms,
    validUntil: d.validUntil,
    changeReason: d.changeReason,
    createdBy: auth.fullName,
  });

  if (rfq) {
    await db.update(rfqs).set({ status: "teklif_verildi", updatedAt: new Date() }).where(eq(rfqs.id, rfq.id));
  }

  await db.insert(integrationEvents).values({
    id: generateId("ie"),
    organizationId: auth.organizationId,
    sourceSystem: "MANUFACTURER_PORTAL",
    targetSystem: "EXIMERA_CORE",
    eventType: "QUOTE_REVISED",
    orderReference: existing.rfqCode,
    idempotencyKey: `idem-quote-${existing.quoteNo}-v${nextVer}`,
    payloadVersion: "1.0",
    status: "basarili",
    payloadSummary: { quoteNo: existing.quoteNo, versionNo: nextVer, unitPrice: d.unitPrice, totalAmount },
  });

  return NextResponse.json({ ok: true, versionNo: nextVer, totalAmount });
}
