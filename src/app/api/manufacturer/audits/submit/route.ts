import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { factoryAuditCriteria, factoryAuditResponses, factoryAudits } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";

// ---------------------------------------------------------------------------
// 25 kriterli ön beyanın EXIMERA incelemesine gönderilmesi
// Kural: her kriterde açıklama (>=15 karakter); 0'dan büyük puan için kanıt referansı zorunlu.
// ---------------------------------------------------------------------------

const schema = z.object({ auditId: z.string().min(1) });

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "audits:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Denetim ID zorunludur." }, { status: 400 });
  }

  const [audit] = await db
    .select()
    .from(factoryAudits)
    .where(
      and(eq(factoryAudits.id, parsed.data.auditId), eq(factoryAudits.organizationId, auth.organizationId))
    )
    .limit(1);
  if (!audit) {
    return NextResponse.json({ error: "Denetim bulunamadı." }, { status: 404 });
  }
  if (audit.status === "incelemede") {
    return NextResponse.json({ error: "Denetim zaten incelemede." }, { status: 409 });
  }
  if (audit.status === "tamamlandi") {
    return NextResponse.json({ error: "Tamamlanmış denetim yeniden gönderilemez." }, { status: 409 });
  }

  const [criteria, responses] = await Promise.all([
    db.select().from(factoryAuditCriteria).where(eq(factoryAuditCriteria.isActive, true)),
    db
      .select()
      .from(factoryAuditResponses)
      .where(eq(factoryAuditResponses.auditId, audit.id)),
  ]);

  if (responses.length < criteria.length) {
    return NextResponse.json(
      { error: "Ön beyan satırları eksik. Denetimi yeniden başlatın.", code: "AUDIT_ROWS_MISSING" },
      { status: 422 }
    );
  }

  const blockers = responses
    .filter((r) => (r.selfDeclaration ?? "").trim().length < 15)
    .map((r) => ({
      orderNo: r.orderNo,
      reason: "Açıklama en az 15 karakter olmalıdır.",
    }));

  for (const r of responses) {
    if (r.selfScore > 0 && (r.evidenceRef ?? "").trim().length === 0) {
      blockers.push({
        orderNo: r.orderNo,
        reason: `Puan ${r.selfScore} verildi ancak kanıt referansı boş.`,
      });
    }
  }

  if (blockers.length > 0) {
    return NextResponse.json(
      {
        error: `${blockers.length} kriterde eksik bilgi var.`,
        code: "AUDIT_INCOMPLETE",
        blockers: blockers.sort((a, b) => a.orderNo - b.orderNo),
      },
      { status: 422 }
    );
  }

  const maxPts = criteria.length * 5;
  const selfSum = responses.reduce((s, r) => s + r.selfScore, 0);
  const selfScore100 = Math.round((selfSum / maxPts) * 1000) / 10;

  await db
    .update(factoryAudits)
    .set({
      status: "incelemede",
      submittedAt: new Date(),
      selfScore100,
      updatedAt: new Date(),
    })
    .where(eq(factoryAudits.id, audit.id));

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "FACTORY_AUDIT_SUBMITTED",
    entityType: "factory_audit",
    entityId: audit.id,
    ipAddress: getClientIp(req),
    details: { auditNo: audit.auditNo, selfScore100, criteria: criteria.length },
  });

  return NextResponse.json({
    ok: true,
    status: "incelemede",
    selfScore100,
    criteriaCount: criteria.length,
    submittedAt: new Date().toISOString(),
  });
}
