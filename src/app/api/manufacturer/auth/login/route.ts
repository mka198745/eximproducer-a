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
import { fakeVerifyPassword, hashPassword, needsRehash, verifyPassword } from "@/lib/password";

const loginSchema = z.object({
  email: z.string().trim().email("Geçerli bir e-posta adresi girin."),
  password: z.string().min(6, "Parola en az 6 karakter olmalıdır."),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`login:${ip}`, 30, 60_000);
  if (!rl.allowed) {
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
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (!user) {
    // Dummy scrypt round: keeps timing identical for unknown e-mails.
    fakeVerifyPassword(parsed.data.password);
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

  if (!user.isActive) {
    fakeVerifyPassword(parsed.data.password);
    await writeAuditLog({
      userEmail: email,
      action: "LOGIN_FAILED",
      entityType: "auth",
      ipAddress: ip,
      details: { reason: "inactive_user" },
      severity: "security",
    });
    return NextResponse.json(
      { error: "Hesabınız devre dışı bırakılmış. Lütfen yöneticinizle iletişime geçin.", code: "ACCOUNT_DISABLED" },
      { status: 403 }
    );
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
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
    const lockedUntil = nextCount >= 8 ? new Date(Date.now() + 10 * 60_000) : null;
    await db
      .update(users)
      .set({ failedLoginCount: nextCount, lockedUntil })
      .where(eq(users.id, user.id));

    await writeAuditLog({
      userId: user.id,
      userEmail: user.email,
      action: "LOGIN_FAILED",
      entityType: "auth",
      ipAddress: ip,
      details: { failedCount: nextCount },
      severity: "security",
    });
    return NextResponse.json(
      { error: "E-posta veya parola hatalı.", code: "INVALID_CREDENTIALS" },
      { status: 401 }
    );
  }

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

  if (!membership || !membership.orgActive) {
    return NextResponse.json(
      { error: "Aktif bir üretici firma üyeliğiniz bulunmamaktadır." },
      { status: 403 }
    );
  }

  await db
    .update(users)
    .set({
      failedLoginCount: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
      // Transparent upgrade of legacy `scrypt:salt:hash` rows.
      ...(needsRehash(user.passwordHash)
        ? { passwordHash: hashPassword(parsed.data.password) }
        : {}),
    })
    .where(eq(users.id, user.id));

  const { token, expiresAt } = await createUserSession({
    userId: user.id,
    organizationId: membership.organizationId,
    ipAddress: ip,
    userAgent: req.headers.get("user-agent") ?? "",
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

  const res = NextResponse.json({
    ok: true,
    // Raw token for the header fallback chain (localStorage -> Bearer header).
    // The cookie is still the primary carrier; the DB only stores its sha256.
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
