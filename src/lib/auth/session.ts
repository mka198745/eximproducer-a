import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  auditLogs,
  organizations,
  organizationUsers,
  users,
  userSessions,
} from "@/db/schema";
import { generateId, generateSessionToken, hashToken } from "@/lib/security/crypto";
import { getPermissionsForRole, hasPermission, ROLE_MAP, RoleCode } from "@/lib/security/rbac";

export const SESSION_COOKIE_NAME = "eximera_mfg_session";
const SESSION_TTL_DAYS = 7;

export interface AuthContext {
  sessionId: string;
  userId: string;
  email: string;
  fullName: string;
  title: string;
  organizationId: string; // Always derived from verified server session — NEVER from client input!
  organizationCode: string;
  organizationName: string;
  organizationBrand: string;
  organizationStatus: string;
  roleCode: RoleCode;
  roleNameTr: string;
  permissions: string[];
}

export function getClientIp(req?: NextRequest | Request): string {
  if (!req) return "127.0.0.1";
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "127.0.0.1";
}

export function isSecureRequest(req?: NextRequest | Request): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  if (!req) return false;
  const proto = req.headers.get("x-forwarded-proto");
  return proto === "https";
}

export async function createUserSession(params: {
  userId: string;
  organizationId: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ token: string; expiresAt: Date; sessionId: string }> {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const sessionId = generateId("sess");

  await db.insert(userSessions).values({
    id: sessionId,
    tokenHash,
    userId: params.userId,
    organizationId: params.organizationId,
    ipAddress: params.ipAddress ?? "",
    userAgent: (params.userAgent ?? "").slice(0, 250),
    expiresAt,
  });

  return { token, expiresAt, sessionId };
}

export function attachSessionCookie(
  res: NextResponse,
  token: string,
  expiresAt: Date,
  req?: NextRequest | Request
) {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: NextResponse, req?: NextRequest | Request) {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    maxAge: 0,
  });
}

async function resolveSessionFromToken(token: string | undefined): Promise<AuthContext | null> {
  if (!token || token.length < 16) return null;
  const tokenHash = hashToken(token);
  const now = new Date();

  const rows = await db
    .select({
      sessionId: userSessions.id,
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      title: users.title,
      userActive: users.isActive,
      organizationId: organizations.id,
      organizationCode: organizations.code,
      organizationName: organizations.legalName,
      organizationBrand: organizations.tradeBrand,
      organizationStatus: organizations.status,
      orgActive: organizations.isActive,
      roleCode: organizationUsers.roleCode,
      customPermissions: organizationUsers.customPermissions,
      membershipActive: organizationUsers.isActive,
    })
    .from(userSessions)
    .innerJoin(users, eq(users.id, userSessions.userId))
    .innerJoin(organizations, eq(organizations.id, userSessions.organizationId))
    .innerJoin(
      organizationUsers,
      and(
        eq(organizationUsers.userId, userSessions.userId),
        eq(organizationUsers.organizationId, userSessions.organizationId)
      )
    )
    .where(
      and(
        eq(userSessions.tokenHash, tokenHash),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, now)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row || !row.userActive || !row.orgActive || !row.membershipActive) {
    return null;
  }

  const roleCode = row.roleCode as RoleCode;
  const roleDef = ROLE_MAP[roleCode];
  const permissions = getPermissionsForRole(roleCode, row.customPermissions);

  return {
    sessionId: row.sessionId,
    userId: row.userId,
    email: row.email,
    fullName: row.fullName,
    title: row.title ?? "",
    organizationId: row.organizationId,
    organizationCode: row.organizationCode,
    organizationName: row.organizationName,
    organizationBrand: row.organizationBrand,
    organizationStatus: row.organizationStatus,
    roleCode,
    roleNameTr: roleDef?.nameTr ?? roleCode,
    permissions,
  };
}

export async function getServerSession(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return resolveSessionFromToken(token);
}

export async function getRequestSession(req: NextRequest): Promise<AuthContext | null> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return resolveSessionFromToken(token);
}

export async function writeAuditLog(params: {
  organizationId?: string | null;
  userId?: string | null;
  userEmail?: string;
  roleCode?: string;
  action: string;
  entityType: string;
  entityId?: string;
  ipAddress?: string;
  details?: Record<string, unknown>;
  severity?: "info" | "warning" | "security";
}) {
  try {
    await db.insert(auditLogs).values({
      id: generateId("alog"),
      organizationId: params.organizationId ?? null,
      userId: params.userId ?? null,
      userEmail: params.userEmail ?? "",
      roleCode: params.roleCode ?? "",
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? "",
      ipAddress: params.ipAddress ?? "",
      details: params.details ?? {},
      severity: params.severity ?? "info",
    });
  } catch {
    // Non-blocking audit logging failure guard
  }
}

export async function requireAuth(
  req: NextRequest,
  requiredPermission?: string
): Promise<{ auth: AuthContext } | { error: NextResponse }> {
  const auth = await getRequestSession(req);
  if (!auth) {
    return {
      error: NextResponse.json(
        { error: "Oturumunuz geçersiz veya süresi dolmuş. Lütfen tekrar giriş yapın." },
        { status: 401 }
      ),
    };
  }

  // Explicitly detect and block client attempts to spoof a foreign organization_id (IDOR guard)
  const queryOrgId =
    req.nextUrl.searchParams.get("organizationId") ||
    req.nextUrl.searchParams.get("organization_id");
  if (queryOrgId && queryOrgId !== auth.organizationId) {
    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "IDOR_BLOCKED",
      entityType: "organization",
      entityId: queryOrgId,
      ipAddress: getClientIp(req),
      details: { path: req.nextUrl.pathname, attemptedOrgId: queryOrgId },
      severity: "security",
    });
    return {
      error: NextResponse.json(
        {
          error:
            "Güvenlik ihlali engellendi: Başka bir üretici organizasyonunun verilerine erişim yetkiniz yok.",
          code: "ORG_ISOLATION_VIOLATION",
        },
        { status: 403 }
      ),
    };
  }

  if (requiredPermission && !hasPermission(auth.permissions, requiredPermission)) {
    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "RBAC_DENIED",
      entityType: "permission",
      entityId: requiredPermission,
      ipAddress: getClientIp(req),
      details: { path: req.nextUrl.pathname, method: req.method },
      severity: "security",
    });
    return {
      error: NextResponse.json(
        {
          error: `Bu işlem için yetkiniz bulunmamaktadır (${requiredPermission}). Rolünüz: ${auth.roleNameTr}.`,
          code: "FORBIDDEN_ROLE",
        },
        { status: 403 }
      ),
    };
  }

  return { auth };
}
