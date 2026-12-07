import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { invitations, organizations, organizationUsers, users } from "@/db/schema";
import {
  attachSessionCookie,
  createUserSession,
  getClientIp,
  sessionCookieOptions,
  writeAuditLog,
} from "@/lib/auth/session";
import { checkRateLimit, generateId, hashToken } from "@/lib/security/crypto";
import { hashPassword, verifyPassword } from "@/lib/password";
import { validatePassword } from "@/lib/security/policy";
import { getSecuritySettings } from "@/lib/settings";
import { logSecurityEvent } from "@/lib/security/events";
import { ROLE_MAP } from "@/lib/security/rbac";

// ---------------------------------------------------------------------------
// Davet kabulü (Bölüm 5 — kullanıcı yönetimi, Bölüm 30 — güvenli onboarding)
// GET  ?token=…  → davet önizlemesi (organizasyon, e-posta, rol)
// POST { token, password?, currentPassword? } → üyelik + oturum
// ---------------------------------------------------------------------------

const acceptSchema = z.object({
  token: z.string().min(16, "Geçersiz davet bağlantısı."),
  password: z.string().max(128).optional(),
  currentPassword: z.string().max(128).optional(),
  fullName: z.string().trim().min(3).max(120).optional(),
});

async function findInvitation(token: string) {
  const [row] = await db
    .select({
      invite: invitations,
      orgName: organizations.legalName,
      orgBrand: organizations.tradeBrand,
      orgActive: organizations.isActive,
    })
    .from(invitations)
    .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
    .where(
      and(
        eq(invitations.tokenHash, hashToken(token)),
        eq(invitations.status, "bekliyor"),
        gt(invitations.expiresAt, new Date())
      )
    )
    .limit(1);
  return row ?? null;
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  if (!token) {
    return NextResponse.json({ error: "Davet jetonu eksik." }, { status: 400 });
  }

  const found = await findInvitation(token);
  if (!found) {
    return NextResponse.json(
      { error: "Davet bağlantısı geçersiz, kullanılmış veya süresi dolmuş.", code: "INVITE_INVALID" },
      { status: 404 }
    );
  }
  if (!found.orgActive) {
    return NextResponse.json(
      { error: "Davet eden organizasyon aktif değil.", code: "ORG_INACTIVE" },
      { status: 403 }
    );
  }

  const [existing] = await db
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .where(eq(users.email, found.invite.email))
    .limit(1);

  return NextResponse.json(
    {
      ok: true,
      email: found.invite.email,
      fullName: found.invite.fullName,
      roleCode: found.invite.roleCode,
      roleNameTr: ROLE_MAP[found.invite.roleCode]?.nameTr ?? found.invite.roleCode,
      organizationName: found.orgName,
      organizationBrand: found.orgBrand,
      invitedBy: found.invite.invitedBy,
      expiresAt: found.invite.expiresAt,
      userExists: Boolean(existing),
      existingFullName: existing?.fullName ?? null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") ?? "";

  const rl = checkRateLimit(`accept-invite:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    await logSecurityEvent({
      eventType: "RATE_LIMITED",
      severity: "warning",
      ipAddress: ip,
      userAgent,
      details: { scope: "accept-invite" },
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

  const parsed = acceptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Doğrulama hatası." },
      { status: 422 }
    );
  }

  const found = await findInvitation(parsed.data.token);
  if (!found) {
    await logSecurityEvent({
      eventType: "INVITE_REJECTED",
      severity: "warning",
      ipAddress: ip,
      userAgent,
      details: { reason: "invalid_or_expired" },
    });
    return NextResponse.json(
      { error: "Davet bağlantısı geçersiz, kullanılmış veya süresi dolmuş.", code: "INVITE_INVALID" },
      { status: 404 }
    );
  }
  if (!found.orgActive) {
    return NextResponse.json(
      { error: "Davet eden organizasyon aktif değil.", code: "ORG_INACTIVE" },
      { status: 403 }
    );
  }

  const invite = found.invite;
  const settings = await getSecuritySettings(invite.organizationId);

  const [existingUser] = await db.select().from(users).where(eq(users.email, invite.email)).limit(1);

  let userId: string;

  if (existingUser) {
    // Mevcut kullanıcı (ör. ikinci bir organizasyona davet): parolasını doğrula.
    if (!parsed.data.currentPassword) {
      return NextResponse.json(
        {
          error: "Bu e-posta ile bir hesap mevcut. Kabul etmek için mevcut parolanızı girin.",
          code: "PASSWORD_REQUIRED",
        },
        { status: 401 }
      );
    }
    if (!existingUser.isActive) {
      return NextResponse.json(
        { error: "Hesabınız devre dışı. Yöneticinizle iletişime geçin.", code: "ACCOUNT_DISABLED" },
        { status: 403 }
      );
    }
    if (!verifyPassword(parsed.data.currentPassword, existingUser.passwordHash)) {
      await logSecurityEvent({
        eventType: "INVITE_REJECTED",
        severity: "warning",
        organizationId: invite.organizationId,
        userId: existingUser.id,
        email: invite.email,
        ipAddress: ip,
        userAgent,
        details: { reason: "wrong_existing_password" },
      });
      return NextResponse.json(
        { error: "Parola hatalı.", code: "INVALID_CREDENTIALS" },
        { status: 401 }
      );
    }
    userId = existingUser.id;
  } else {
    if (!parsed.data.password) {
      return NextResponse.json(
        { error: "Hesabınızı oluşturmak için bir parola belirleyin.", code: "PASSWORD_REQUIRED" },
        { status: 422 }
      );
    }
    const policy = validatePassword(parsed.data.password, {
      settings,
      email: invite.email,
      fullName: parsed.data.fullName ?? invite.fullName,
    });
    if (!policy.ok) {
      await logSecurityEvent({
        eventType: "PASSWORD_POLICY_REJECTED",
        severity: "info",
        organizationId: invite.organizationId,
        email: invite.email,
        ipAddress: ip,
        userAgent,
        details: { scope: "accept-invite", errors: policy.errors },
      });
      return NextResponse.json(
        { error: "Parola politikasına uyulmadı.", code: "PASSWORD_POLICY", errors: policy.errors },
        { status: 422 }
      );
    }

    userId = generateId("usr");
    await db.insert(users).values({
      id: userId,
      email: invite.email,
      passwordHash: hashPassword(parsed.data.password),
      fullName: parsed.data.fullName ?? invite.fullName,
      title: ROLE_MAP[invite.roleCode]?.nameTr ?? "",
      isActive: true,
    });
  }

  // Üyelik: yoksa oluştur, varsa yeniden etkinleştir + rolü güncelle.
  const [membership] = await db
    .select()
    .from(organizationUsers)
    .where(
      and(
        eq(organizationUsers.organizationId, invite.organizationId),
        eq(organizationUsers.userId, userId)
      )
    )
    .limit(1);

  if (membership) {
    await db
      .update(organizationUsers)
      .set({ roleCode: invite.roleCode, isActive: true })
      .where(eq(organizationUsers.id, membership.id));
  } else {
    await db.insert(organizationUsers).values({
      id: generateId("ou"),
      organizationId: invite.organizationId,
      userId,
      roleCode: invite.roleCode,
      isDefault: true,
      isActive: true,
    });
  }

  await db
    .update(invitations)
    .set({ status: "kabul_edildi", acceptedAt: new Date(), acceptedUserId: userId })
    .where(eq(invitations.id, invite.id));

  const ttlDays = Number(settings.session_ttl_days ?? 7);
  const { token: sessionToken, expiresAt } = await createUserSession({
    userId,
    organizationId: invite.organizationId,
    ipAddress: ip,
    userAgent,
    ttlDays,
  });

  await writeAuditLog({
    organizationId: invite.organizationId,
    userId,
    userEmail: invite.email,
    roleCode: invite.roleCode,
    action: "INVITATION_ACCEPTED",
    entityType: "invitation",
    entityId: invite.id,
    ipAddress: ip,
  });
  await logSecurityEvent({
    eventType: "INVITE_ACCEPTED",
    severity: "info",
    organizationId: invite.organizationId,
    userId,
    email: invite.email,
    ipAddress: ip,
    details: { roleCode: invite.roleCode, newUser: !existingUser },
  });

  const res = NextResponse.json(
    {
      ok: true,
      token: sessionToken,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: userId,
        email: invite.email,
        fullName: parsed.data.fullName ?? existingUser?.fullName ?? invite.fullName,
        roleCode: invite.roleCode,
        roleNameTr: ROLE_MAP[invite.roleCode]?.nameTr ?? invite.roleCode,
        organizationId: invite.organizationId,
        organizationName: found.orgName,
      },
    },
    { status: 200 }
  );
  attachSessionCookie(res, sessionToken, expiresAt, req);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Session-Cookie-Mode", JSON.stringify(sessionCookieOptions(req)));
  return res;
}
