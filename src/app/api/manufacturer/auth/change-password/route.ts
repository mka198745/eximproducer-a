import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users, userSessions } from "@/db/schema";
import { getClientIp, getRequestSession, writeAuditLog } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/password";
import { checkRateLimit } from "@/lib/security/crypto";

const schema = z.object({
  currentPassword: z.string().min(1, "Mevcut parola zorunludur."),
  newPassword: z
    .string()
    .min(10, "Yeni parola en az 10 karakter olmalıdır.")
    .max(128, "Yeni parola çok uzun.")
    .regex(/[A-Za-zÇĞİÖŞÜçğıöşü]/, "Yeni parola en az bir harf içermelidir.")
    .regex(/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/, "Yeni parola en az bir sayı veya sembol içermelidir."),
});

/**
 * POST /api/manufacturer/auth/change-password { currentPassword, newPassword }
 * Verifies the current password, stores a fresh scrypt hash and revokes every
 * other session of the user (the current one stays valid).
 */
export async function POST(req: NextRequest) {
  const auth = await getRequestSession(req);
  if (!auth) {
    return NextResponse.json(
      { error: "Oturumunuz geçersiz. Lütfen tekrar giriş yapın.", code: "UNAUTHENTICATED" },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(`change-password:${auth.userId}`, 10, 60_000);
  if (!rl.allowed) {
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
  if (!user || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "PASSWORD_CHANGE_FAILED",
      entityType: "user",
      entityId: auth.userId,
      ipAddress: getClientIp(req),
      severity: "security",
    });
    return NextResponse.json(
      { error: "Mevcut parola hatalı.", code: "INVALID_CURRENT_PASSWORD" },
      { status: 401 }
    );
  }

  await db
    .update(users)
    .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
    .where(eq(users.id, auth.userId));

  await db
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(userSessions.userId, auth.userId), ne(userSessions.id, auth.sessionId)));

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "PASSWORD_CHANGED",
    entityType: "user",
    entityId: auth.userId,
    ipAddress: getClientIp(req),
    severity: "security",
  });

  return NextResponse.json({ ok: true });
}
