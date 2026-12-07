import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users, userSessions } from "@/db/schema";
import { getClientIp, getRequestSession, writeAuditLog } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/password";
import { checkRateLimit } from "@/lib/security/crypto";
import { validatePassword, passwordStrength } from "@/lib/security/policy";
import { getSecuritySettings } from "@/lib/settings";
import { logSecurityEvent } from "@/lib/security/events";

const schema = z.object({
  currentPassword: z.string().min(1, "Mevcut parola zorunludur."),
  newPassword: z.string().min(1, "Yeni parola zorunludur.").max(128, "Yeni parola çok uzun."),
});

/**
 * POST /api/manufacturer/auth/change-password { currentPassword, newPassword }
 * Mevcut parolayı doğrular, organizasyon parola politikasını uygular,
 * yeni scrypt özeti yazar ve diğer tüm oturumları iptal eder.
 */
export async function POST(req: NextRequest) {
  const auth = await getRequestSession(req);
  if (!auth) {
    return NextResponse.json(
      { error: "Oturumunuz geçersiz. Lütfen tekrar giriş yapın.", code: "UNAUTHENTICATED" },
      { status: 401 }
    );
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`change-password:${auth.userId}`, 10, 60_000);
  if (!rl.allowed) {
    await logSecurityEvent({
      eventType: "RATE_LIMITED",
      severity: "warning",
      organizationId: auth.organizationId,
      userId: auth.userId,
      email: auth.email,
      ipAddress: ip,
      details: { scope: "change-password" },
    });
    return NextResponse.json(
      { error: `Çok fazla deneme. ${rl.retryAfterSec} saniye sonra tekrar deneyin.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Doğrulama hatası." }, { status: 422 });
  }

  const [user] = await db.select().from(users).where(eq(users.id, auth.userId)).limit(1);
  if (!user) {
    return NextResponse.json({ error: "Kullanıcı bulunamadı." }, { status: 404 });
  }

  if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
    await logSecurityEvent({
      eventType: "LOGIN_FAILED",
      severity: "warning",
      organizationId: auth.organizationId,
      userId: auth.userId,
      email: auth.email,
      ipAddress: ip,
      details: { scope: "change-password", reason: "invalid_current_password" },
    });
    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "PASSWORD_CHANGE_FAILED",
      entityType: "user",
      entityId: auth.userId,
      ipAddress: ip,
      severity: "security",
    });
    return NextResponse.json(
      { error: "Mevcut parola hatalı.", code: "INVALID_CURRENT_PASSWORD" },
      { status: 401 }
    );
  }

  if (parsed.data.currentPassword === parsed.data.newPassword) {
    return NextResponse.json(
      { error: "Yeni parola mevcut paroladan farklı olmalıdır.", code: "PASSWORD_REUSED" },
      { status: 422 }
    );
  }

  const settings = await getSecuritySettings(auth.organizationId);
  const policy = validatePassword(parsed.data.newPassword, {
    settings,
    email: auth.email,
    fullName: auth.fullName,
  });
  if (!policy.ok) {
    await logSecurityEvent({
      eventType: "PASSWORD_POLICY_REJECTED",
      severity: "info",
      organizationId: auth.organizationId,
      userId: auth.userId,
      email: auth.email,
      ipAddress: ip,
      details: { scope: "change-password", errors: policy.errors },
    });
    return NextResponse.json(
      { error: "Parola politikasına uyulmadı.", code: "PASSWORD_POLICY", errors: policy.errors },
      { status: 422 }
    );
  }

  await db
    .update(users)
    .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
    .where(eq(users.id, auth.userId));

  // Diğer oturumları iptal et (mevcut oturum açık kalır).
  const revoked = await db
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(userSessions.userId, auth.userId), ne(userSessions.id, auth.sessionId)))
    .returning({ id: userSessions.id });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "PASSWORD_CHANGED",
    entityType: "user",
    entityId: auth.userId,
    ipAddress: ip,
    details: { revokedOtherSessions: revoked.length },
    severity: "security",
  });
  await logSecurityEvent({
    eventType: "PASSWORD_CHANGED",
    severity: "info",
    organizationId: auth.organizationId,
    userId: auth.userId,
    email: auth.email,
    ipAddress: ip,
    details: { revokedOtherSessions: revoked.length },
  });

  return NextResponse.json({
    ok: true,
    revokedOtherSessions: revoked.length,
    strength: passwordStrength(parsed.data.newPassword),
  });
}
