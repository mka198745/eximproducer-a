import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { organizationUsers, users } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId, hashPassword } from "@/lib/security/crypto";
import { ALL_PERMISSIONS, ROLE_DEFINITIONS, ROLE_MAP } from "@/lib/security/rbac";
import { validatePassword } from "@/lib/security/policy";
import { logSecurityEvent } from "@/lib/security/events";

const PERMISSION_CODES = new Set(ALL_PERMISSIONS.map((p) => p.code));

const createUserSchema = z.object({
  fullName: z.string().trim().min(3, "Ad soyad zorunludur."),
  email: z.string().trim().email("Geçerli e-posta girin."),
  title: z.string().trim().optional().default(""),
  phone: z.string().trim().optional().default(""),
  roleCode: z.string().refine((v) => Boolean(ROLE_MAP[v]), "Geçersiz rol kodu."),
  password: z.string().min(8, "Parola en az 8 karakter olmalıdır."),
});

const patchUserSchema = z.object({
  membershipId: z.string().min(1),
  roleCode: z.string().refine((v) => Boolean(ROLE_MAP[v]), "Geçersiz rol.").optional(),
  isActive: z.boolean().optional(),
  customPermissions: z
    .array(z.string())
    .max(ALL_PERMISSIONS.length)
    .refine((codes) => codes.every((c) => PERMISSION_CODES.has(c)), "Geçersiz izin kodu.")
    .optional(),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "users:read");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const members = await db
    .select({
      membershipId: organizationUsers.id,
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      title: users.title,
      phone: users.phone,
      roleCode: organizationUsers.roleCode,
      customPermissions: organizationUsers.customPermissions,
      isActive: organizationUsers.isActive,
      lastLoginAt: users.lastLoginAt,
      createdAt: organizationUsers.createdAt,
    })
    .from(organizationUsers)
    .innerJoin(users, eq(users.id, organizationUsers.userId))
    .where(eq(organizationUsers.organizationId, auth.organizationId));

  return NextResponse.json({
    users: members.map((m) => ({
      ...m,
      roleNameTr: ROLE_MAP[m.roleCode]?.nameTr ?? m.roleCode,
    })),
    roles: ROLE_DEFINITIONS,
    permissions: ALL_PERMISSIONS,
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "users:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Doğrulama hatası." },
      { status: 400 }
    );
  }

  const policy = validatePassword(parsed.data.password, {
    email: parsed.data.email,
    fullName: parsed.data.fullName,
  });
  if (!policy.ok) {
    await logSecurityEvent({
      eventType: "PASSWORD_POLICY_REJECTED",
      severity: "info",
      organizationId: auth.organizationId,
      userId: auth.userId,
      email: auth.email,
      ipAddress: getClientIp(req),
      details: { scope: "user_create", targetEmail: parsed.data.email.toLowerCase(), errors: policy.errors },
    });
    return NextResponse.json(
      { error: "Parola politikasına uymuyor.", code: "PASSWORD_POLICY", errors: policy.errors },
      { status: 422 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const exists = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (exists.length > 0) {
    return NextResponse.json({ error: "Bu e-posta zaten kayıtlı." }, { status: 409 });
  }

  const userId = generateId("usr");
  const membershipId = generateId("ou");

  await db.insert(users).values({
    id: userId,
    email,
    passwordHash: hashPassword(parsed.data.password),
    fullName: parsed.data.fullName,
    title: parsed.data.title,
    phone: parsed.data.phone,
    isActive: true,
  });

  await db.insert(organizationUsers).values({
    id: membershipId,
    organizationId: auth.organizationId,
    userId,
    roleCode: parsed.data.roleCode,
    isDefault: true,
    isActive: true,
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "USER_CREATED",
    entityType: "user",
    entityId: userId,
    ipAddress: getClientIp(req),
    details: { email, roleCode: parsed.data.roleCode },
    severity: "security",
  });
  await logSecurityEvent({
    eventType: "USER_CREATED",
    severity: "info",
    organizationId: auth.organizationId,
    userId: auth.userId,
    email: auth.email,
    ipAddress: getClientIp(req),
    details: { targetEmail: email, roleCode: parsed.data.roleCode },
  });

  return NextResponse.json({ ok: true, id: membershipId }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "users:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Geçersiz güncelleme verisi." }, { status: 400 });
  }

  const [updated] = await db
    .update(organizationUsers)
    .set({
      ...(parsed.data.roleCode ? { roleCode: parsed.data.roleCode } : {}),
      ...(typeof parsed.data.isActive === "boolean" ? { isActive: parsed.data.isActive } : {}),
      ...(parsed.data.customPermissions ? { customPermissions: parsed.data.customPermissions } : {}),
    })
    .where(
      and(
        eq(organizationUsers.id, parsed.data.membershipId),
        eq(organizationUsers.organizationId, auth.organizationId)
      )
    )
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Kullanıcı organizasyonunuzda bulunamadı." }, { status: 404 });
  }

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "USER_ROLE_UPDATED",
    entityType: "organization_user",
    entityId: updated.id,
    ipAddress: getClientIp(req),
    details: parsed.data,
    severity: "security",
  });
  await logSecurityEvent({
    eventType: parsed.data.isActive === false ? "USER_DEACTIVATED" : "USER_UPDATED",
    severity: "info",
    organizationId: auth.organizationId,
    userId: auth.userId,
    email: auth.email,
    ipAddress: getClientIp(req),
    details: {
      membershipId: updated.id,
      roleCode: parsed.data.roleCode ?? null,
      isActive: parsed.data.isActive ?? null,
      customPermissionCount: parsed.data.customPermissions?.length ?? null,
    },
  });

  return NextResponse.json({ ok: true });
}
