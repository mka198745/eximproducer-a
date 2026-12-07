import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { factoryAuditResponses, factoryAudits } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";

// ---------------------------------------------------------------------------
// Denetçi değerlendirmesi (Bölüm 7.4) — 0-5 puan, NCR/CAPA ve kapanış
// Bu uç, EXIMERA denetçisinin portal içi karşılığıdır; audits:write yetkisi ister.
// ---------------------------------------------------------------------------

const responseSchema = z.object({
  responseId: z.string().min(1),
  auditorScore: z.coerce.number().int().min(0).max(5),
  auditorComment: z.string().trim().max(1000).optional().default(""),
  nonConformity: z.string().trim().max(1000).optional().default(""),
  correctiveAction: z.string().trim().max(1000).optional().default(""),
  capaStatus: z.enum(["yok", "acik", "kapandi"]).optional().default("yok"),
});

const reviewSchema = z.object({
  auditId: z.string().min(1),
  summaryNote: z.string().trim().max(2000).optional().default(""),
  complete: z.boolean().optional().default(false),
  responses: z.array(responseSchema).min(1),
});

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "audits:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Değerlendirme verisi geçersiz." },
      { status: 422 }
    );
  }

  const [audit] = await db
    .select()
    .from(factoryAudits)
    .where(and(eq(factoryAudits.id, parsed.data.auditId), eq(factoryAudits.organizationId, auth.organizationId)))
    .limit(1);
  if (!audit) {
    return NextResponse.json({ error: "Denetim bulunamadı." }, { status: 404 });
  }
  if (audit.status === "on_beyan") {
    return NextResponse.json(
      { error: "Ön beyan incelemeye gönderilmeden değerlendirilemez.", code: "AUDIT_NOT_SUBMITTED" },
      { status: 409 }
    );
  }

  const existing = await db
    .select()
    .from(factoryAuditResponses)
    .where(eq(factoryAuditResponses.auditId, audit.id));
  const existingIds = new Set(existing.map((r) => r.id));
  const unknown = parsed.data.responses.find((r) => !existingIds.has(r.responseId));
  if (unknown) {
    return NextResponse.json({ error: "Değerlendirme satırı bu denetime ait değil." }, { status: 400 });
  }

  for (const r of parsed.data.responses) {
    await db
      .update(factoryAuditResponses)
      .set({
        auditorScore: r.auditorScore,
        auditorComment: r.auditorComment,
        nonConformity: r.nonConformity,
        correctiveAction: r.correctiveAction,
        capaStatus: r.capaStatus,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(factoryAuditResponses.id, r.responseId),
          eq(factoryAuditResponses.organizationId, auth.organizationId)
        )
      );
  }

  const refreshed = await db
    .select()
    .from(factoryAuditResponses)
    .where(eq(factoryAuditResponses.auditId, audit.id));

  const scored = refreshed.filter((r) => r.auditorScore !== null);
  const auditorScore100 =
    scored.length > 0
      ? Math.round((scored.reduce((s, r) => s + (r.auditorScore ?? 0), 0) / (refreshed.length * 5)) * 1000) / 10
      : 0;
  const openCapa = refreshed.filter((r) => r.capaStatus === "acik").length;

  let status = audit.status;
  let reviewedAt = audit.reviewedAt;
  if (parsed.data.complete) {
    if (scored.length < refreshed.length) {
      return NextResponse.json(
        {
          error: `Tüm kriterler puanlanmadan denetim kapatılamaz (${scored.length}/${refreshed.length}).`,
          code: "AUDIT_REVIEW_INCOMPLETE",
        },
        { status: 422 }
      );
    }
    status = openCapa > 0 ? "capa_bekliyor" : "tamamlandi";
    reviewedAt = new Date();
  }

  await db
    .update(factoryAudits)
    .set({
      status,
      auditorScore100,
      summaryNote: parsed.data.summaryNote || audit.summaryNote,
      reviewedAt,
      reviewedBy: parsed.data.complete ? auth.fullName : audit.reviewedBy,
      updatedAt: new Date(),
    })
    .where(eq(factoryAudits.id, audit.id));

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: parsed.data.complete ? "FACTORY_AUDIT_REVIEWED" : "FACTORY_AUDIT_SCORED",
    entityType: "factory_audit",
    entityId: audit.id,
    ipAddress: getClientIp(req),
    details: {
      auditNo: audit.auditNo,
      scoredCount: scored.length,
      auditorScore100,
      openCapa,
      status,
    },
    severity: "security",
  });

  return NextResponse.json({
    ok: true,
    status,
    auditorScore100,
    scoredCount: scored.length,
    openCapa,
    reviewedAt: reviewedAt?.toISOString() ?? null,
  });
}
