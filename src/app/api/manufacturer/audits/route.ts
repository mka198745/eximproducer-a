import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  factoryAuditCriteria,
  factoryAuditResponses,
  factoryAudits,
  manufacturerFactories,
} from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";

const updateRespSchema = z.object({
  responseId: z.string().min(1),
  selfScore: z.coerce.number().int().min(0).max(5),
  selfDeclaration: z.string().trim().default(""),
  evidenceRef: z.string().trim().default(""),
  correctiveAction: z.string().trim().optional(),
  capaStatus: z.enum(["yok", "acik", "kapandi"]).optional(),
});

const createAuditSchema = z.object({
  factoryId: z.string().min(1),
  auditType: z.enum(["onboarding", "periyodik", "takip"]).default("periyodik"),
  auditDate: z.string().min(8),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "audits:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [criteria, audits, factories] = await Promise.all([
    db.select().from(factoryAuditCriteria).orderBy(factoryAuditCriteria.orderNo),
    db.select().from(factoryAudits).where(eq(factoryAudits.organizationId, orgId)).orderBy(desc(factoryAudits.createdAt)),
    db.select().from(manufacturerFactories).where(eq(manufacturerFactories.organizationId, orgId)),
  ]);

  const activeAuditId = req.nextUrl.searchParams.get("auditId") || audits[0]?.id;
  const responses = activeAuditId
    ? await db
        .select()
        .from(factoryAuditResponses)
        .where(
          and(
            eq(factoryAuditResponses.auditId, activeAuditId),
            eq(factoryAuditResponses.organizationId, orgId)
          )
        )
        .orderBy(factoryAuditResponses.orderNo)
    : [];

  const respMap = new Map(responses.map((r) => [r.criterionId, r]));
  const rows = criteria.map((c) => ({
    criterion: c,
    response: respMap.get(c.id) ?? null,
  }));

  return NextResponse.json({ audits, factories, activeAuditId, rows });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "audits:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = createAuditSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Fabrika ve tarih bilgileri zorunludur." }, { status: 400 });
  }

  const [fac] = await db
    .select()
    .from(manufacturerFactories)
    .where(and(eq(manufacturerFactories.id, parsed.data.factoryId), eq(manufacturerFactories.organizationId, auth.organizationId)))
    .limit(1);
  if (!fac) {
    return NextResponse.json({ error: "Tesis organizasyonunuzda bulunamadı." }, { status: 404 });
  }

  const auditId = generateId("aud");
  const auditNo = `EXM-AUD-${new Date().getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  await db.insert(factoryAudits).values({
    id: auditId,
    organizationId: auth.organizationId,
    factoryId: fac.id,
    auditNo,
    auditType: parsed.data.auditType,
    status: "on_beyan",
    auditDate: parsed.data.auditDate,
    selfScore100: 0,
    auditorScore100: 0,
  });

  const criteria = await db.select().from(factoryAuditCriteria).orderBy(factoryAuditCriteria.orderNo);
  for (const c of criteria) {
    await db.insert(factoryAuditResponses).values({
      id: generateId("ar"),
      organizationId: auth.organizationId,
      auditId,
      criterionId: c.id,
      orderNo: c.orderNo,
      selfScore: 0,
      selfDeclaration: "",
      capaStatus: "yok",
    });
  }

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "FACTORY_AUDIT_STARTED",
    entityType: "factory_audit",
    entityId: auditId,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true, id: auditId, auditNo }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "audits:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = updateRespSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Puan 0 ile 5 arasında olmalıdır." }, { status: 400 });
  }

  const [target] = await db
    .select({ auditId: factoryAuditResponses.auditId })
    .from(factoryAuditResponses)
    .where(
      and(
        eq(factoryAuditResponses.id, parsed.data.responseId),
        eq(factoryAuditResponses.organizationId, auth.organizationId)
      )
    )
    .limit(1);
  if (!target) {
    return NextResponse.json({ error: "Denetim kriteri bulunamadı." }, { status: 404 });
  }
  const [auditState] = await db
    .select({ status: factoryAudits.status })
    .from(factoryAudits)
    .where(and(eq(factoryAudits.id, target.auditId), eq(factoryAudits.organizationId, auth.organizationId)))
    .limit(1);
  if (auditState && auditState.status !== "on_beyan") {
    return NextResponse.json(
      { error: "İncelemeye gönderilmiş denetim ön beyanı düzenlenemez.", code: "AUDIT_LOCKED" },
      { status: 409 }
    );
  }

  const [updated] = await db
    .update(factoryAuditResponses)
    .set({
      selfScore: parsed.data.selfScore,
      selfDeclaration: parsed.data.selfDeclaration,
      evidenceRef: parsed.data.evidenceRef,
      ...(parsed.data.correctiveAction !== undefined ? { correctiveAction: parsed.data.correctiveAction } : {}),
      ...(parsed.data.capaStatus ? { capaStatus: parsed.data.capaStatus } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(factoryAuditResponses.id, parsed.data.responseId),
        eq(factoryAuditResponses.organizationId, auth.organizationId)
      )
    )
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Denetim kriteri bulunamadı." }, { status: 404 });
  }

  // Recalculate 100-point audit score (25 criteria * 5 max = 125 => * 100 / 125)
  const all = await db
    .select()
    .from(factoryAuditResponses)
    .where(eq(factoryAuditResponses.auditId, updated.auditId));

  const maxPts = all.length * 5 || 125;
  const selfSum = all.reduce((s, r) => s + r.selfScore, 0);
  const selfScore100 = Math.round((selfSum / maxPts) * 1000) / 10;

  const audRows = all.filter((r) => r.auditorScore !== null);
  const audScore100 =
    audRows.length > 0
      ? Math.round((audRows.reduce((s, r) => s + (r.auditorScore ?? 0), 0) / (audRows.length * 5)) * 1000) / 10
      : 0;

  await db
    .update(factoryAudits)
    .set({ selfScore100, auditorScore100: audScore100, updatedAt: new Date() })
    .where(eq(factoryAudits.id, updated.auditId));

  return NextResponse.json({ ok: true, selfScore100, auditorScore100: audScore100 });
}
