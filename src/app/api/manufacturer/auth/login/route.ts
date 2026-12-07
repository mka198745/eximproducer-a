import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { organizations, organizationUsers, users } from "@/db/schema";
import {
  attachSessionCookie,
  createUserSession,
  getClientIp,
  sessionCookieOptions,
  writeAuditLog,
} from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/security/crypto";
import { hashPassword, needsRehash, verifyPassword, fakeVerifyPassword } from "@/lib/password";
import { getSecuritySettings } from "@/lib/settings";
import { logSecurityEvent } from "@/lib/security/events";

const loginSchema = z.object({
  email: z.string().trim().email("Geçerli bir e-posta adresi girin."),
  password: z.string().min(1, "Parola zorunludur."),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") ?? "";

  const rl = checkRateLimit(`login:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    await logSecurityEvent({
      eventType: "RATE_LIMITED",
      severity: "warning",
      ipAddress: ip,
      userAgent,
      details: { scope: "login", retryAfterSec: rl.retryAfterSec },
    });
    return NextResponse.json(
      { error: `Çok fazla giriş denemesi. Lütfen ${rl.retryAfterSec} saniye sonra tekrar deneyin.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Doğrulama hatası." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();

  // E-posta bazlı ikinci hız sınırı (dağıtık IP denemelerine karşı).
  const emailRl = checkRateLimit(`login-email:${email}`, 10, 60_000);
  if (!emailRl.allowed) {
    await logSecurityEvent({
      eventType: "RATE_LIMITED",
      severity: "warning",
      ipAddress: ip,
      userAgent,
      email,
      details: { scope: "login-email", retryAfterSec: emailRl.retryAfterSec },
    });
    return NextResponse.json(
      { error: `Bu hesap için çok fazla deneme yapıldı. ${emailRl.retryAfterSec} saniye sonra tekrar deneyin.` },
      { status: 429 }
    );
  }

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (!user) {
    // Zamanlama sızıntısını engellemek için sahte scrypt turu.
    fakeVerifyPassword(parsed.data.password);
    await logSecurityEvent({
      eventType: "LOGIN_FAILED",
      severity: "warning",
      ipAddress: ip,
      userAgent,
      email,
      details: { reason: "unknown_user" },
    });
    await writeAuditLog({
      userEmail: email,
      action: "LOGIN_FAILED",
      entityType: "auth",
      ipAddress: ip,
      details: { reason: "unknown_user" },
      severity: "security",
    });
    return NextResponse.json(
      { error: "E-posta veya parola hatalı.", code: "INVALID_CREDENTIALS" },
      { status: 401 }
    );
  }

  // Üyelik, kilit politikasından önce çözülür: eşikler organizasyona özel olabilir.
  const [membership] = await db
    .select({
      organizationId: organizationUsers.organizationId,
      roleCode: organizationUsers.roleCode,
      orgName: organizations.legalName,
      orgActive: organizations.isActive,
    })
    .from(organizationUsers)
    .innerJoin(organizations, eq(organizations.id, organizationUsers.organizationId))
    .where(and(eq(organizationUsers.userId, user.id), eq(organizationUsers.isActive, true)))
    .limit(1);

  const settings = await getSecuritySettings(membership?.organizationId ?? null);
  const maxFailedLogins = Number(settings.max_failed_logins ?? 8);
  const lockMinutes = Number(settings.lock_minutes ?? 10);
  const sessionTtlDays = Number(settings.session_ttl_days ?? 7);

  if (!user.isActive) {
    fakeVerifyPassword(parsed.data.password);
    await logSecurityEvent({
      eventType: "LOGIN_FAILED",
      severity: "warning",
      organizationId: membership?.organizationId,
      userId: user.id,
      ipAddress: ip,
      userAgent,
      email,
      details: { reason: "inactive_user" },
    });
    return NextResponse.json(
      { error: "Hesabınız devre dışı bırakılmış. Lütfen yöneticinizle iletişime geçin.", code: "ACCOUNT_DISABLED" },
      { status: 403 }
    );
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await logSecurityEvent({
      eventType: "LOGIN_LOCKED",
      severity: "critical",
      organizationId: membership?.organizationId,
      userId: user.id,
      ipAddress: ip,
      userAgent,
      email,
      details: { lockedUntil: user.lockedUntil.toISOString() },
    });
    return NextResponse.json(
      {
        error: "Çok fazla hatalı deneme nedeniyle hesabınız geçici olarak kilitlendi.",
        code: "ACCOUNT_LOCKED",
        lockedUntil: user.lockedUntil,
      },
      { status: 423 }
    );
  }

  const ok = verifyPassword(parsed.data.password, user.passwordHash);
  if (!ok) {
    const nextCount = user.failedLoginCount + 1;
    const lockedUntil =
      nextCount >= maxFailedLogins ? new Date(Date.now() + lockMinutes * 60_000) : null;

    await db
      .update(users)
      .set({ failedLoginCount: nextCount, lockedUntil })
      .where(eq(users.id, user.id));

    await logSecurityEvent({
      eventType: lockedUntil ? "LOGIN_LOCKED" : "LOGIN_FAILED",
      severity: lockedUntil ? "critical" : "warning",
      organizationId: membership?.organizationId,
      userId: user.id,
      ipAddress: ip,
      userAgent,
      email,
      details: {
        failedCount: nextCount,
        threshold: maxFailedLogins,
        ...(lockedUntil ? { lockedUntil: lockedUntil.toISOString() } : {}),
      },
    });
    await writeAuditLog({
      userId: user.id,
      userEmail: user.email,
      action: "LOGIN_FAILED",
      entityType: "auth",
      ipAddress: ip,
      details: { failedCount: nextCount, locked: Boolean(lockedUntil) },
      severity: "security",
    });

    return NextResponse.json(
      {
        error: lockedUntil
          ? `Çok fazla hatalı deneme nedeniyle hesabınız ${lockMinutes} dakika kilitlendi.`
          : "E-posta veya parola hatalı.",
        code: lockedUntil ? "ACCOUNT_LOCKED" : "INVALID_CREDENTIALS",
        ...(lockedUntil ? { lockedUntil } : {}),
      },
      { status: lockedUntil ? 423 : 401 }
    );
  }

  if (!membership || !membership.orgActive) {
    await logSecurityEvent({
      eventType: "LOGIN_FAILED",
      severity: "warning",
      userId: user.id,
      ipAddress: ip,
      userAgent,
      email,
      details: { reason: "no_active_membership" },
    });
    return NextResponse.json(
      { error: "Aktif bir üretici firma üyeliğiniz bulunmamaktadır.", code: "NO_MEMBERSHIP" },
      { status: 403 }
    );
  }

  await db
    .update(users)
    .set({
      failedLoginCount: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
      // Eski `scrypt:salt:hash` kayıtlarını şeffaf biçimde yükselt.
      ...(needsRehash(user.passwordHash)
        ? { passwordHash: hashPassword(parsed.data.password) }
        : {}),
    })
    .where(eq(users.id, user.id));

  const { token, expiresAt } = await createUserSession({
    userId: user.id,
    organizationId: membership.organizationId,
    ipAddress: ip,
    userAgent,
    ttlDays: sessionTtlDays,
  });

  await writeAuditLog({
    organizationId: membership.organizationId,
    userId: user.id,
    userEmail: user.email,
    roleCode: membership.roleCode,
    action: "LOGIN_SUCCESS",
    entityType: "session",
    ipAddress: ip,
    severity: "info",
  });
  await logSecurityEvent({
    eventType: "LOGIN_SUCCESS",
    severity: "info",
    organizationId: membership.organizationId,
    userId: user.id,
    email: user.email,
    ipAddress: ip,
    userAgent,
    details: { roleCode: membership.roleCode },
  });

  const res = NextResponse.json({
    ok: true,
    // Başlık tabanlı kimlik zinciri için ham token (DB'de yalnız sha256'sı var).
    token,
    expiresAt: expiresAt.toISOString(),
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      roleCode: membership.roleCode,
      organizationId: membership.organizationId,
      organizationName: membership.orgName,
    },
  });
  attachSessionCookie(res, token, expiresAt, req);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Auth-Source", "cookie+token");
  res.headers.set("X-Session-Cookie-Mode", JSON.stringify(sessionCookieOptions(req)));
  return res;
}
