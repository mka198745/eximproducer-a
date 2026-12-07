import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  factoryProductionLines,
  integrationEvents,
  notifications,
  productionDelays,
  productionUpdates,
  purchaseOrders,
} from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";
import { PRODUCTION_STAGES } from "@/lib/security/rbac";

const updateWipSchema = z.object({
  type: z.literal("wip"),
  orderId: z.string().min(1),
  stageCode: z.string().min(1),
  completionPct: z.coerce.number().int().min(0).max(100),
  producedQty: z.coerce.number().min(0),
  plannedStart: z.string().optional(),
  actualStart: z.string().optional(),
  plannedEnd: z.string().optional(),
  actualEnd: z.string().optional(),
  note: z.string().trim().default(""),
  delayReason: z.string().trim().default(""),
});

const delaySchema = z.object({
  type: z.literal("delay"),
  orderId: z.string().min(1),
  estimatedNewEndDate: z.string().min(8, "Yeni tahmini bitiş tarihi zorunludur."),
  reasonCategory: z.enum(["hammadde", "makine_arizasi", "kalite_revizyon", "enerji", "isgucu", "diger"]),
  reasonDetail: z.string().trim().min(5, "Gecikme açıklaması zorunludur."),
  affectedOrders: z.string().trim().default(""),
  alternativePlan: z.string().trim().default(""),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "production:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [orders, updates, delays, lines] = await Promise.all([
    db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)).orderBy(purchaseOrders.productionEndDate),
    db.select().from(productionUpdates).where(eq(productionUpdates.organizationId, orgId)).orderBy(desc(productionUpdates.createdAt)),
    db.select().from(productionDelays).where(eq(productionDelays.organizationId, orgId)).orderBy(desc(productionDelays.createdAt)),
    db.select().from(factoryProductionLines).where(eq(factoryProductionLines.organizationId, orgId)),
  ]);

  return NextResponse.json({
    orders,
    updates,
    delays,
    lines,
    stages: PRODUCTION_STAGES,
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "production:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);

  // Immutable Delay Registration (Section 14.4 — delays are never deleted!)
  if (body?.type === "delay") {
    const parsed = delaySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Gecikme alanları eksik." }, { status: 400 });
    }
    const d = parsed.data;
    const [order] = await db
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.id, d.orderId), eq(purchaseOrders.organizationId, auth.organizationId)))
      .limit(1);
    if (!order) return NextResponse.json({ error: "Sipariş bulunamadı." }, { status: 404 });

    const orig = new Date(`${order.productionEndDate}T00:00:00Z`).getTime();
    const est = new Date(`${d.estimatedNewEndDate}T00:00:00Z`).getTime();
    const delayDays = Math.max(1, Math.round((est - orig) / 86400000));

    const id = generateId("pd");
    await db.insert(productionDelays).values({
      id,
      organizationId: auth.organizationId,
      orderId: order.id,
      poNumber: order.poNumber,
      originalEndDate: order.productionEndDate,
      estimatedNewEndDate: d.estimatedNewEndDate,
      delayDays,
      reasonCategory: d.reasonCategory,
      reasonDetail: d.reasonDetail,
      affectedOrders: d.affectedOrders || order.poNumber,
      alternativePlan: d.alternativePlan,
      notifiedEximera: true,
      status: "acik",
      reportedBy: auth.fullName,
    });

    await db
      .update(purchaseOrders)
      .set({ status: "gecikmede", updatedAt: new Date() })
      .where(eq(purchaseOrders.id, order.id));

    await db.insert(notifications).values({
      id: generateId("ntf"),
      organizationId: auth.organizationId,
      type: "kritik",
      title: `Gecikme Bildirildi: ${order.poNumber} (+${delayDays} gün)`,
      body: `Yeni tahmini bitiş: ${d.estimatedNewEndDate}. EXIMERA merkezi otomatik olarak bilgilendirildi.`,
      linkUrl: "/uretici/panel/uretim",
    });

    await db.insert(integrationEvents).values({
      id: generateId("ie"),
      organizationId: auth.organizationId,
      sourceSystem: "MANUFACTURER_PORTAL",
      targetSystem: "EXIMERA_CORE",
      eventType: "DELAY_REPORTED",
      orderReference: order.poNumber,
      idempotencyKey: `idem-delay-${order.poNumber}-${Date.now()}`,
      payloadVersion: "1.0",
      status: "basarili",
      payloadSummary: { poNumber: order.poNumber, delayDays, estimatedNewEndDate: d.estimatedNewEndDate },
    });

    return NextResponse.json({ ok: true, id, delayDays }, { status: 201 });
  }

  // WIP Stage Update (Enforces Sample Approval Gate per Section 13!)
  const parsed = updateWipSchema.safeParse({ ...body, type: "wip" });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "WIP alanları hatalı." }, { status: 400 });
  }
  const d = parsed.data;
  const stage = PRODUCTION_STAGES.find((s) => s.code === d.stageCode);
  if (!stage) {
    return NextResponse.json({ error: "Geçersiz üretim aşaması." }, { status: 400 });
  }

  const [order] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, d.orderId), eq(purchaseOrders.organizationId, auth.organizationId)))
    .limit(1);
  if (!order) return NextResponse.json({ error: "Sipariş bulunamadı." }, { status: 404 });

  // Hard Business Rule: Mass production (stageOrder >= 5) CANNOT start without approved sample or EXIMERA exception!
  if (stage.order >= 5 && order.sampleRequired && !order.sampleApproved && !order.sampleExceptionGranted) {
    return NextResponse.json(
      {
        error: `${order.poNumber} için teknik numune onayı alınmadan seri üretim aşamasına (${stage.nameTr}) geçilemez! Önce Numune Yönetimi ekranından onayı tamamlayın veya EXIMERA yetkili istisnası talep edin.`,
        code: "SAMPLE_GATE_BLOCKED",
      },
      { status: 409 }
    );
  }

  const remainingQty = Math.max(0, Math.round((order.quantity - d.producedQty) * 100) / 100);
  const id = generateId("pu");

  await db.insert(productionUpdates).values({
    id,
    organizationId: auth.organizationId,
    orderId: order.id,
    poNumber: order.poNumber,
    stageCode: stage.code,
    stageNameTr: stage.nameTr,
    stageOrder: stage.order,
    plannedStart: d.plannedStart || order.productionStartDate,
    actualStart: d.actualStart || new Date().toISOString().slice(0, 10),
    plannedEnd: d.plannedEnd || order.productionEndDate,
    actualEnd: d.actualEnd || (d.completionPct === 100 ? new Date().toISOString().slice(0, 10) : null),
    completionPct: d.completionPct,
    producedQty: d.producedQty,
    remainingQty,
    unit: order.unit,
    note: d.note,
    delayReason: d.delayReason,
    updatedBy: auth.fullName,
  });

  let nextStatus = order.status;
  if (stage.order === 12 && d.completionPct >= 100) nextStatus = "yuklemeye_hazir";
  else if (stage.order === 11) nextStatus = "paketlemede";
  else if (stage.order === 10) nextStatus = "kalite_kontrolde";
  else if (stage.order >= 5 && order.status !== "gecikmede") nextStatus = "uretimde";

  await db
    .update(purchaseOrders)
    .set({
      currentStage: stage.nameTr,
      progressPct: d.completionPct,
      status: nextStatus,
      updatedAt: new Date(),
    })
    .where(eq(purchaseOrders.id, order.id));

  await db.insert(integrationEvents).values({
    id: generateId("ie"),
    organizationId: auth.organizationId,
    sourceSystem: "MANUFACTURER_PORTAL",
    targetSystem: "EXIMERA_CORE",
    eventType: "WIP_UPDATED",
    orderReference: order.poNumber,
    idempotencyKey: `idem-wip-${order.poNumber}-${stage.code}-${d.completionPct}-${Date.now()}`,
    payloadVersion: "1.0",
    status: "basarili",
    payloadSummary: { poNumber: order.poNumber, stage: stage.nameTr, completionPct: d.completionPct, producedQty: d.producedQty },
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "PRODUCTION_WIP_UPDATED",
    entityType: "purchase_order",
    entityId: order.poNumber,
    ipAddress: getClientIp(req),
    details: { stage: stage.nameTr, completionPct: d.completionPct },
  });

  return NextResponse.json({ ok: true, id, nextStatus }, { status: 201 });
}
