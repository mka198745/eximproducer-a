import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { nonConformityReports, purchaseOrders, qualityInspections } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";
import { hasPermission } from "@/lib/security/rbac";

const qcSchema = z.object({
  type: z.literal("inspection"),
  orderId: z.string().min(1),
  inspectionType: z.enum([
    "hammadde_giris",
    "uretim_ici",
    "nihai_urun",
    "paketleme",
    "numune_test",
    "laboratuvar",
    "uygunluk",
  ]),
  inspectionDate: z.string().min(8),
  lotNumber: z.string().trim().min(2),
  checkedQty: z.coerce.number().positive(),
  acceptedQty: z.coerce.number().min(0),
  rejectedQty: z.coerce.number().min(0).default(0),
  criteriaSummary: z.string().trim().default(""),
  testResults: z.string().trim().default(""),
  result: z.enum(["kabul", "sartli_kabul", "red"]),
});

const ncrSchema = z.object({
  type: z.literal("ncr"),
  orderId: z.string().min(1),
  lotNumber: z.string().trim().min(2),
  severity: z.enum(["dusuk", "orta", "yuksek", "kritik"]),
  defectCategory: z.string().trim().min(2),
  description: z.string().trim().min(5),
  rootCause: z.string().trim().default(""),
  correctiveAction: z.string().trim().default(""),
  preventiveAction: z.string().trim().default(""),
  ownerName: z.string().trim().min(2),
  dueDate: z.string().min(8),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "quality:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [inspections, ncrs, orders] = await Promise.all([
    db.select().from(qualityInspections).where(eq(qualityInspections.organizationId, orgId)).orderBy(desc(qualityInspections.createdAt)),
    db.select().from(nonConformityReports).where(eq(nonConformityReports.organizationId, orgId)).orderBy(desc(nonConformityReports.createdAt)),
    db.select({ id: purchaseOrders.id, poNumber: purchaseOrders.poNumber, productName: purchaseOrders.productName, unit: purchaseOrders.unit }).from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)),
  ]);

  const checked = inspections.reduce((s, i) => s + i.checkedQty, 0);
  const accepted = inspections.reduce((s, i) => s + i.acceptedQty, 0);

  return NextResponse.json({
    inspections,
    ncrs,
    orders,
    summary: {
      totalInspections: inspections.length,
      passRatePct: checked > 0 ? Math.round((accepted / checked) * 1000) / 10 : null,
      openNcrs: ncrs.filter((n) => n.status !== "kapandi").length,
      closedNcrs: ncrs.filter((n) => n.status === "kapandi").length,
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "quality:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  if (body?.type === "ncr") {
    const parsed = ncrSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "NCR alanları eksik." }, { status: 400 });
    }
    const d = parsed.data;
    const [order] = await db
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.id, d.orderId), eq(purchaseOrders.organizationId, auth.organizationId)))
      .limit(1);
    if (!order) return NextResponse.json({ error: "Sipariş bulunamadı." }, { status: 404 });

    const id = generateId("ncr");
    const ncrNumber = `NCR-${new Date().getUTCFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    await db.insert(nonConformityReports).values({
      id,
      organizationId: auth.organizationId,
      orderId: order.id,
      poNumber: order.poNumber,
      ncrNumber,
      productName: order.productName,
      lotNumber: d.lotNumber,
      severity: d.severity,
      defectCategory: d.defectCategory,
      description: d.description,
      rootCause: d.rootCause,
      correctiveAction: d.correctiveAction,
      preventiveAction: d.preventiveAction,
      ownerName: d.ownerName,
      dueDate: d.dueDate,
      status: "acik",
    });

    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "NCR_CREATED",
      entityType: "ncr",
      entityId: ncrNumber,
      ipAddress: getClientIp(req),
      severity: d.severity === "kritik" ? "warning" : "info",
    });

    return NextResponse.json({ ok: true, id, ncrNumber }, { status: 201 });
  }

  const parsed = qcSchema.safeParse({ ...body, type: "inspection" });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Kontrol alanları eksik." }, { status: 400 });
  }
  const d = parsed.data;
  const [order] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, d.orderId), eq(purchaseOrders.organizationId, auth.organizationId)))
    .limit(1);
  if (!order) return NextResponse.json({ error: "Sipariş bulunamadı." }, { status: 404 });

  const id = generateId("qc");
  const inspectionNo = `QC-${new Date().getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  await db.insert(qualityInspections).values({
    id,
    organizationId: auth.organizationId,
    orderId: order.id,
    poNumber: order.poNumber,
    inspectionNo,
    inspectionType: d.inspectionType,
    inspectionDate: d.inspectionDate,
    inspectorName: auth.fullName,
    productName: order.productName,
    lotNumber: d.lotNumber,
    checkedQty: d.checkedQty,
    acceptedQty: d.acceptedQty,
    rejectedQty: d.rejectedQty,
    unit: order.unit,
    criteriaSummary: d.criteriaSummary,
    testResults: d.testResults,
    result: d.result,
  });

  return NextResponse.json({ ok: true, id, inspectionNo }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "quality:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const id = String(body?.id || "");
  const nextStatus = String(body?.status || "");
  if (!id || !["acik", "aksiyonda", "dogrulama_bekliyor", "kapandi"].includes(nextStatus)) {
    return NextResponse.json({ error: "Geçersiz NCR güncellemesi." }, { status: 400 });
  }

  if (nextStatus === "kapandi" && !hasPermission(auth.permissions, "quality:close_ncr")) {
    return NextResponse.json(
      { error: "NCR kapatma onayı yalnızca Kalite Müdürü veya Firma Sahibi tarafından verilebilir." },
      { status: 403 }
    );
  }

  const [updated] = await db
    .update(nonConformityReports)
    .set({
      status: nextStatus,
      ...(body.rootCause !== undefined ? { rootCause: String(body.rootCause) } : {}),
      ...(body.correctiveAction !== undefined ? { correctiveAction: String(body.correctiveAction) } : {}),
      ...(body.preventiveAction !== undefined ? { preventiveAction: String(body.preventiveAction) } : {}),
      ...(nextStatus === "kapandi" ? { closedBy: auth.fullName, closedAt: new Date() } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(nonConformityReports.id, id), eq(nonConformityReports.organizationId, auth.organizationId)))
    .returning();

  if (!updated) return NextResponse.json({ error: "NCR kaydı bulunamadı." }, { status: 404 });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: nextStatus === "kapandi" ? "NCR_CLOSED" : "NCR_UPDATED",
    entityType: "ncr",
    entityId: updated.ncrNumber,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
