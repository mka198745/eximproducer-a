import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { invitations, organizationUsers, users } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId, hashToken } from "@/lib/security/crypto";
import { ROLE_MAP } from "@/lib/security/rbac";
import { getSecuritySettings } from "@/lib/settings";
import { logSecurityEvent } from "@/lib/security/events";

const createSchema = z.object({
  email: z.string().trim().email("Geçerli bir e-posta girin."),
  fullName: z.string().trim().min(3, "Ad soyad zorunludur."),
  roleCode: z.string().refine((v) => Boolean(ROLE_MAP[v]), "Geçersiz rol kodu."),
  note: z.string().trim().max(200).optional().default(""),
});

const cancelSchema = z.object({ id: z.string().min(1) });

function publicInvite(row: typeof invitations.$inferSelect, now = new Date()) {
  const expired = row.status === "bekliyor" && row.expiresAt.getTime() <= now.getTime();
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    roleCode: row.roleCode,
    roleNameTr: ROLE_MAP[row.roleCode]?.nameTr ?? row.roleCode,
    status: expired ? "suresi_doldu" : row.status,
    note: row.note,
    invitedBy: row.invitedBy,
    expiresAt: row.expiresAt,
    acceptedAt: row.acceptedAt,
    createdAt: row.createdAt,
  };
}

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "users:read");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const rows = await db
    .select()
    .from(invitations)
    .where(eq(invitations.organizationId, auth.organizationId))
    .orderBy(desc(invitations.createdAt));

  return NextResponse.json(
    {
      invitations: rows.map((r) => publicInvite(r)),
      summary: {
        pending: rows.filter((r) => r.status === "bekliyor" && r.expiresAt > new Date()).length,
        accepted: rows.filter((r) => r.status === "kabul_edildi").length,
        cancelled: rows.filter((r) => r.status === "iptal").length,
        expired: rows.filter((r) => r.status === "bekliyor" && r.expiresAt <= new Date()).length,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "users:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const ip = getClientIp(req);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Doğrulama hatası." },
      { status: 422 }
    );
  }

  const email = parsed.data.email.toLowerCase();

  // Zaten bu organizasyonda aktif üye mi?
  const [existingMember] = await db
    .select({ id: organizationUsers.id })
    .from(organizationUsers)
    .innerJoin(users, eq(users.id, organizationUsers.userId))
    .where(and(eq(organizationUsers.organizationId, auth.organizationId), eq(users.email, email)))
    .limit(1);

  if (existingMember) {
    return NextResponse.json(
      { error: "Bu e-posta adresi zaten organizasyonunuzda kayıtlı.", code: "ALREADY_MEMBER" },
      { status: 409 }
    );
  }

  // Açık davet var mı? (aynı e-posta için yeni davet üretmek yerine eskisini iptal et)
  const openInvites = await db
    .select({ id: invitations.id })
    .from(invitations)
    .where(
      and(
        eq(invitations.organizationId, auth.organizationId),
        eq(invitations.email, email),
        eq(invitations.status, "bekliyor")
      )
    );

  if (openInvites.length > 0) {
    await db
      .update(invitations)
      .set({ status: "iptal" })
      .where(inArray(invitations.id, openInvites.map((i) => i.id)));
  }

  const settings = await getSecuritySettings(auth.organizationId);
  const ttlHours = Number(settings.invite_ttl_hours ?? 72);
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
  const inviteId = generateId("inv");

  await db.insert(invitations).values({
    id: inviteId,
    organizationId: auth.organizationId,
    email,
    fullName: parsed.data.fullName,
    roleCode: parsed.data.roleCode,
    status: "bekliyor",
    invitedBy: auth.email,
    tokenHash: hashToken(token),
    note: parsed.data.note ?? "",
    expiresAt,
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "INVITATION_CREATED",
    entityType: "invitation",
    entityId: inviteId,
    ipAddress: ip,
    details: { email, roleCode: parsed.data.roleCode, ttlHours },
  });
  await logSecurityEvent({
    eventType: "INVITE_CREATED",
    severity: "info",
    organizationId: auth.organizationId,
    userId: auth.userId,
    email,
    ipAddress: ip,
    details: { roleCode: parsed.data.roleCode, ttlHours },
  });

  return NextResponse.json(
    {
      ok: true,
      id: inviteId,
      expiresAt,
      // Ham token yalnızca bir kez döner; DB'de sha256'sı saklanır.
      inviteToken: token,
      invitePath: `/uretici/davet?token=${encodeURIComponent(token)}`,
      roleNameTr: ROLE_MAP[parsed.data.roleCode]?.nameTr ?? parsed.data.roleCode,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(req: NextRequest) {
  const guard = await requireAuth(req, "users:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = cancelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Davet seçilmedi." }, { status: 400 });
  }

  const [updated] = await db
    .update(invitations)
    .set({ status: "iptal" })
    .where(
      and(
        eq(invitations.id, parsed.data.id),
        eq(invitations.organizationId, auth.organizationId),
        eq(invitations.status, "bekliyor")
      )
    )
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "İptal edilebilir davet bulunamadı." }, { status: 404 });
  }

  await logSecurityEvent({
    eventType: "INVITE_REVOKED",
    severity: "info",
    organizationId: auth.organizationId,
    userId: auth.userId,
    email: updated.email,
    ipAddress: getClientIp(req),
    details: { invitationId: updated.id },
  });

  return NextResponse.json({ ok: true });
}
