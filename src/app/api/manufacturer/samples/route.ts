import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { purchaseOrders, sampleRecords } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";

const createSampleSchema = z.object({
  orderId: z.string().min(1),
  plannedReadyDate: z.string().min(8),
  technicalSpecs: z.string().trim().default(""),
  testResults: z.string().trim().default(""),
  courierName: z.string().trim().default(""),
  trackingNo: z.string().trim().default(""),
});

const patchSampleSchema = z.object({
  id: z.string().min(1),
  status: z.enum([
    "hazirlaniyor",
    "gonderilmeye_hazir",
    "gonderildi",
    "inceleniyor",
    "revizyon_istendi",
    "onaylandi",
    "reddedildi",
  ]),
  courierName: z.string().trim().optional(),
  trackingNo: z.string().trim().optional(),
  sentDate: z.string().trim().optional(),
  testResults: z.string().trim().optional(),
  incrementVersion: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "samples:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [samples, orders] = await Promise.all([
    db.select().from(sampleRecords).where(eq(sampleRecords.organizationId, orgId)).orderBy(desc(sampleRecords.updatedAt)),
    db.select({ id: purchaseOrders.id, poNumber: purchaseOrders.poNumber, productName: purchaseOrders.productName, productVersionNo: purchaseOrders.productVersionNo, sampleApproved: purchaseOrders.sampleApproved }).from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)),
  ]);

  return NextResponse.json({ samples, orders });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "samples:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = createSampleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Sipariş ve planlanan tarih zorunludur." }, { status: 400 });
  }

  const [order] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, parsed.data.orderId), eq(purchaseOrders.organizationId, auth.organizationId)))
    .limit(1);
  if (!order) return NextResponse.json({ error: "Sipariş bulunamadı." }, { status: 404 });

  const id = generateId("smp");
  const sampleCode = `SMP-${new Date().getUTCFullYear()}-${Math.floor(100 + Math.random() * 900)}`;

  await db.insert(sampleRecords).values({
    id,
    organizationId: auth.organizationId,
    orderId: order.id,
    poNumber: order.poNumber,
    sampleCode,
    productName: order.productName,
    productVersionNo: order.productVersionNo,
    sampleVersionNo: 1,
    plannedReadyDate: parsed.data.plannedReadyDate,
    technicalSpecs: parsed.data.technicalSpecs,
    testResults: parsed.data.testResults,
    courierName: parsed.data.courierName,
    trackingNo: parsed.data.trackingNo,
    status: parsed.data.trackingNo ? "gonderildi" : "hazirlaniyor",
    sentDate: parsed.data.trackingNo ? new Date().toISOString().slice(0, 10) : null,
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "SAMPLE_CREATED",
    entityType: "sample_record",
    entityId: sampleCode,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true, id, sampleCode }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "samples:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = patchSampleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Geçersiz numune güncellemesi." }, { status: 400 });
  }

  const d = parsed.data;
  const [existing] = await db
    .select()
    .from(sampleRecords)
    .where(and(eq(sampleRecords.id, d.id), eq(sampleRecords.organizationId, auth.organizationId)))
    .limit(1);
  if (!existing) return NextResponse.json({ error: "Numune kaydı bulunamadı." }, { status: 404 });

  const nextVer = d.incrementVersion ? existing.sampleVersionNo + 1 : existing.sampleVersionNo;
  await db
    .update(sampleRecords)
    .set({
      status: d.status,
      sampleVersionNo: nextVer,
      ...(d.courierName !== undefined ? { courierName: d.courierName } : {}),
      ...(d.trackingNo !== undefined ? { trackingNo: d.trackingNo } : {}),
      ...(d.sentDate ? { sentDate: d.sentDate } : d.status === "gonderildi" ? { sentDate: new Date().toISOString().slice(0, 10) } : {}),
      ...(d.testResults !== undefined ? { testResults: d.testResults } : {}),
      ...(d.status === "onaylandi" ? { approvedAt: new Date(), approvedBy: "EXIMERA Teknik Onay (Simülasyon)" } : {}),
      updatedAt: new Date(),
    })
    .where(eq(sampleRecords.id, existing.id));

  if (d.status === "onaylandi") {
    await db
      .update(purchaseOrders)
      .set({ sampleApproved: true, updatedAt: new Date() })
      .where(and(eq(purchaseOrders.id, existing.orderId), eq(purchaseOrders.organizationId, auth.organizationId)));
  }

  return NextResponse.json({ ok: true });
}
