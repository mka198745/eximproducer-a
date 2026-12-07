import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { manufacturerDocuments } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { daysUntil } from "@/lib/manufacturer-db/adapter";

// ---------------------------------------------------------------------------
// Sertifika uyumluluk özeti (Bölüm 8.3)
// GET  → geçerlilik kovaları, asgari kapsam kontrolü, yenileme kuyruğu
// POST → { action: "request_renewal", documentId } yenileme talebi aç
// ---------------------------------------------------------------------------

const MINIMUM_SCOPE = [
  { categoryCode: "iso_sertifika", label: "ISO Yönetim Sistemi Sertifikası", required: true },
  { categoryCode: "sektorel_sertifika", label: "Sektörel / CE-EN Sertifikası", required: true },
] as const;

const postSchema = z.object({
  action: z.literal("request_renewal"),
  documentId: z.string().min(1),
  note: z.string().trim().max(300).optional().default(""),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "documents:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const rows = await db
    .select()
    .from(manufacturerDocuments)
    .where(and(eq(manufacturerDocuments.organizationId, orgId), eq(manufacturerDocuments.scope, "sertifika")));

  const certificates = rows.map((d) => {
    const daysRemaining = daysUntil(d.expiryDate);
    const expired = daysRemaining !== null && daysRemaining < 0;
    return {
      id: d.id,
      title: d.title,
      categoryCode: d.categoryCode,
      categoryNameTr: d.categoryNameTr,
      documentNo: d.documentNo,
      issuer: d.issuer,
      issueDate: d.issueDate,
      expiryDate: d.expiryDate,
      status: d.status,
      daysRemaining,
      expired,
      renewalRequested: d.renewalRequested,
      fileId: d.fileId,
      verifiedAt: d.verifiedAt,
    };
  });

  const valid = certificates.filter((c) => !c.expired && c.status === "onaylandi");
  const buckets = {
    expired: certificates.filter((c) => c.expired),
    critical30: certificates.filter((c) => !c.expired && c.daysRemaining !== null && c.daysRemaining <= 30),
    warning60: certificates.filter((c) => !c.expired && c.daysRemaining !== null && c.daysRemaining > 30 && c.daysRemaining <= 60),
    upcoming90: certificates.filter((c) => !c.expired && c.daysRemaining !== null && c.daysRemaining > 60 && c.daysRemaining <= 90),
    valid,
    noExpiry: certificates.filter((c) => c.daysRemaining === null),
  };

  const scope = MINIMUM_SCOPE.map((m) => {
    const matched = valid.filter((c) => c.categoryCode === m.categoryCode);
    return {
      categoryCode: m.categoryCode,
      label: m.label,
      required: m.required,
      satisfied: matched.length > 0,
      validCount: matched.length,
    };
  });

  const missingRequired = scope.filter((s) => s.required && !s.satisfied);

  return NextResponse.json(
    {
      certificates,
      buckets,
      scope,
      renewalQueue: certificates
        .filter((c) => (c.expired || (c.daysRemaining !== null && c.daysRemaining <= 60)) && !c.renewalRequested)
        .sort((a, b) => (a.daysRemaining ?? 9999) - (b.daysRemaining ?? 9999)),
      summary: {
        total: certificates.length,
        valid: valid.length,
        expiringSoon: buckets.critical30.length + buckets.warning60.length,
        expired: buckets.expired.length,
        renewalRequested: certificates.filter((c) => c.renewalRequested).length,
        complianceOk: missingRequired.length === 0,
        missingRequired: missingRequired.map((m) => m.label),
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "documents:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Geçersiz yenileme talebi." }, { status: 400 });
  }

  const [doc] = await db
    .select()
    .from(manufacturerDocuments)
    .where(
      and(
        eq(manufacturerDocuments.id, parsed.data.documentId),
        eq(manufacturerDocuments.organizationId, auth.organizationId)
      )
    )
    .limit(1);
  if (!doc) {
    return NextResponse.json({ error: "Sertifika bulunamadı." }, { status: 404 });
  }
  if (doc.scope !== "sertifika") {
    return NextResponse.json({ error: "Yalnızca sertifikalar için yenileme talebi açılabilir." }, { status: 400 });
  }
  if (doc.renewalRequested) {
    return NextResponse.json({ ok: true, alreadyRequested: true });
  }

  await db
    .update(manufacturerDocuments)
    .set({
      renewalRequested: true,
      verificationNote: parsed.data.note || "Yenileme talebi sertifika uyum ekranından oluşturuldu.",
      updatedAt: new Date(),
    })
    .where(eq(manufacturerDocuments.id, doc.id));

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "CERTIFICATE_RENEWAL_REQUESTED",
    entityType: "manufacturer_document",
    entityId: doc.id,
    ipAddress: getClientIp(req),
    details: { title: doc.title, expiryDate: doc.expiryDate },
  });

  return NextResponse.json({ ok: true });
}
