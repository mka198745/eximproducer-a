import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  auditLogs,
  manufacturerAuthNonces,
  organizations,
  organizationUsers,
  users,
  userSessions,
} from "@/db/schema";
import { generateId, generateSessionToken, hashToken } from "@/lib/security/crypto";
import { getPermissionsForRole, hasPermission, ROLE_MAP, RoleCode } from "@/lib/security/rbac";

export const SESSION_COOKIE_NAME = "eximera_mfg_session";
const SESSION_TTL_DAYS = 7;
export const SESSION_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60;
export const HANDOFF_TTL_SECONDS = 120;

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

/** How the caller proved identity — useful for diagnostics. */
export type AuthSource = "cookie" | "bearer" | "x-auth-token";

export function getClientIp(req?: NextRequest | Request): string {
  if (!req) return "127.0.0.1";
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "127.0.0.1";
}

// ---------------------------------------------------------------------------
// Cookie strategy
//
// The portal is frequently rendered inside an iframe (Arena preview, embedded
// dashboards). A plain `SameSite=Lax` cookie is never sent there, which made
// login appear to "work" and then bounce straight back to /uretici/giris.
//
//   localhost / plain http  -> SameSite=Lax
//   https                   -> SameSite=None; Secure; Partitioned (CHIPS)
//
// COOKIE_SECURE=true|false still overrides HTTPS detection when needed.
// ---------------------------------------------------------------------------

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"]);

export function getRequestHostname(req?: NextRequest | Request): string {
  if (!req) return "";
  const raw = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return raw.replace(/:\d+$/, "");
}

export function isLocalRequest(req?: NextRequest | Request): boolean {
  if (!req) return true;
  const host = getRequestHostname(req);
  if (!host) return true;
  return LOCAL_HOSTNAMES.has(host) || host.endsWith(".localhost");
}

export function isSecureRequest(req?: NextRequest | Request): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  if (!req) return process.env.NODE_ENV === "production";
  const proto = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase();
  if (proto) return proto === "https";
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}

export interface SessionCookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax" | "none";
  partitioned?: boolean;
  path: string;
}

/**
 * Cross-site (iframe) safe cookie attributes. `Partitioned` + `SameSite=None`
 * keeps the session alive inside third-party iframes while staying httpOnly.
 */
export function sessionCookieOptions(req?: NextRequest | Request): SessionCookieOptions {
  const secure = isSecureRequest(req);
  const local = isLocalRequest(req);
  const crossSite = !local && secure;
  return {
    httpOnly: true,
    // SameSite=None REQUIRES Secure, otherwise browsers drop the cookie.
    secure: crossSite ? true : secure,
    sameSite: crossSite ? "none" : "lax",
    ...(crossSite ? { partitioned: true } : {}),
    path: "/",
  };
}

export async function createUserSession(params: {
  userId: string;
  organizationId: string;
  ipAddress?: string;
  userAgent?: string;
  /** Oturum ömrü (gün). Verilmezse 7 gün; sistem ayarlarından geçilebilir. */
  ttlDays?: number;
}): Promise<{ token: string; expiresAt: Date; sessionId: string }> {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const ttlDays = Math.min(30, Math.max(1, params.ttlDays ?? SESSION_TTL_DAYS));
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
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
  const policy = sessionCookieOptions(req);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    ...policy,
    expires: expiresAt,
    maxAge: Math.max(60, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
  });
}

export function clearSessionCookie(res: NextResponse, req?: NextRequest | Request) {
  const policy = sessionCookieOptions(req);
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    ...policy,
    maxAge: 0,
    expires: new Date(0),
  });
}

// ---------------------------------------------------------------------------
// Token extraction — cookie first, then Authorization: Bearer, then X-Auth-Token
// ---------------------------------------------------------------------------

export interface RequestToken {
  token: string;
  source: AuthSource;
}

/**
 * All token candidates in priority order: Authorization: Bearer,
 * X-Auth-Token, then the session cookie. Callers try each one until a session
 * resolves, so a stale localStorage token can never mask a valid cookie.
 */
export function getRequestTokens(req?: NextRequest | Request): RequestToken[] {
  if (!req) return [];
  const found: RequestToken[] = [];
  const seen = new Set<string>();

  const push = (token: string | undefined | null, source: AuthSource) => {
    const value = token?.trim();
    if (!value || value.length < 16 || seen.has(value)) return;
    seen.add(value);
    found.push({ token: value, source });
  };

  const authHeader = req.headers.get("authorization");
  if (authHeader && /^bearer\s+/i.test(authHeader)) {
    push(authHeader.replace(/^bearer\s+/i, ""), "bearer");
  }
  push(req.headers.get("x-auth-token"), "x-auth-token");

  const cookieToken =
    typeof (req as NextRequest).cookies?.get === "function"
      ? (req as NextRequest).cookies.get(SESSION_COOKIE_NAME)?.value
      : parseCookieHeader(req.headers.get("cookie"), SESSION_COOKIE_NAME);
  push(cookieToken, "cookie");

  return found;
}

export function getRequestToken(req?: NextRequest | Request): RequestToken | null {
  return getRequestTokens(req)[0] ?? null;
}

/** Public origin as seen by the browser (proxy-aware). */
export function getRequestOrigin(req: NextRequest | Request): string {
  const forwardedHost = (req.headers.get("x-forwarded-host") || "").split(",")[0].trim();
  const host = forwardedHost || (req.headers.get("host") || "").trim();
  const proto =
    (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim() ||
    (() => {
      try {
        return new URL(req.url).protocol.replace(":", "");
      } catch {
        return "http";
      }
    })();
  if (host) return `${proto || "http"}://${host}`;
  try {
    return new URL(req.url).origin;
  } catch {
    return "";
  }
}

export function parseCookieHeader(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.split("=");
    if (rawKey?.trim() === name) {
      const value = rest.join("=").trim();
      if (!value) return undefined;
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Session resolution
// ---------------------------------------------------------------------------

const sessionSelection = {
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
  sessionExpiresAt: userSessions.expiresAt,
  sessionRevokedAt: userSessions.revokedAt,
};

type SessionRow = {
  sessionId: string;
  userId: string;
  email: string;
  fullName: string;
  title: string | null;
  userActive: boolean;
  organizationId: string;
  organizationCode: string;
  organizationName: string;
  organizationBrand: string;
  organizationStatus: string;
  orgActive: boolean;
  roleCode: string;
  customPermissions: unknown;
  membershipActive: boolean;
  sessionExpiresAt: Date;
  sessionRevokedAt: Date | null;
};

function toAuthContext(row: SessionRow | undefined): AuthContext | null {
  if (!row) return null;
  if (!row.userActive || !row.orgActive || !row.membershipActive) return null;
  if (row.sessionRevokedAt) return null;
  if (row.sessionExpiresAt.getTime() <= Date.now()) return null;

  const roleCode = row.roleCode as RoleCode;
  const roleDef = ROLE_MAP[roleCode];
  const permissions = getPermissionsForRole(roleCode, (row.customPermissions as string[] | null) ?? null);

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

function baseSessionQuery() {
  return db
    .select(sessionSelection)
    .from(userSessions)
    .innerJoin(users, eq(users.id, userSessions.userId))
    .innerJoin(organizations, eq(organizations.id, userSessions.organizationId))
    .innerJoin(
      organizationUsers,
      and(
        eq(organizationUsers.userId, userSessions.userId),
        eq(organizationUsers.organizationId, userSessions.organizationId)
      )
    );
}

/** Resolve a raw session token (DB stores only its sha256 hash). */
export async function resolveSessionFromToken(token: string | undefined): Promise<AuthContext | null> {
  if (!token || token.length < 16) return null;
  const rows = await baseSessionQuery()
    .where(
      and(
        eq(userSessions.tokenHash, hashToken(token)),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, new Date())
      )
    )
    .limit(1);
  return toAuthContext(rows[0] as SessionRow | undefined);
}

/** Resolve a session by its primary key (used by the handoff/claim flow). */
export async function resolveSessionById(sessionId: string): Promise<AuthContext | null> {
  if (!sessionId) return null;
  const rows = await baseSessionQuery().where(eq(userSessions.id, sessionId)).limit(1);
  return toAuthContext(rows[0] as SessionRow | undefined);
}

/** Alias kept close to the wording of the reference auth engine. */
export const getUserByToken = resolveSessionFromToken;

export async function getServerSession(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return resolveSessionFromToken(token);
}

/**
 * Authorization: Bearer -> X-Auth-Token -> cookie chain. Every candidate is
 * tried until one resolves, so an expired token in localStorage never hides a
 * valid cookie session.
 */
export async function getRequestSession(req: NextRequest): Promise<AuthContext | null> {
  for (const candidate of getRequestTokens(req)) {
    const auth = await resolveSessionFromToken(candidate.token);
    if (auth) return auth;
  }
  return null;
}

export async function getRequestSessionWithSource(
  req: NextRequest
): Promise<{ auth: AuthContext; source: AuthSource } | null> {
  for (const candidate of getRequestTokens(req)) {
    const auth = await resolveSessionFromToken(candidate.token);
    if (auth) return { auth, source: candidate.source };
  }
  return null;
}

export async function revokeSession(sessionId: string): Promise<void> {
  await db.update(userSessions).set({ revokedAt: new Date() }).where(eq(userSessions.id, sessionId));
}

export async function revokeSessionByToken(token: string): Promise<void> {
  if (!token || token.length < 16) return;
  await db
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(userSessions.tokenHash, hashToken(token)), isNull(userSessions.revokedAt)));
}

/**
 * Issues a fresh token for an already-authenticated session and revokes the old
 * one (rotation). Used by the claim endpoint, which only knows the session id.
 */
export async function rotateSessionToken(
  auth: AuthContext,
  meta?: { ipAddress?: string; userAgent?: string; ttlDays?: number }
): Promise<{ token: string; expiresAt: Date; sessionId: string }> {
  const created = await createUserSession({
    userId: auth.userId,
    organizationId: auth.organizationId,
    ipAddress: meta?.ipAddress,
    userAgent: meta?.userAgent,
    ttlDays: meta?.ttlDays,
  });
  await revokeSession(auth.sessionId);
  return created;
}

// ---------------------------------------------------------------------------
// Handoff nonces (single-use, 120s) — bridges cookie-blocking iframes
// ---------------------------------------------------------------------------

export async function mintHandoffNonce(params: {
  sessionId: string;
  userId: string;
  organizationId: string;
  ttlSeconds?: number;
}): Promise<{ nonce: string; expiresAt: Date }> {
  const nonce = crypto.randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + (params.ttlSeconds ?? HANDOFF_TTL_SECONDS) * 1000);

  await db.insert(manufacturerAuthNonces).values({
    id: generateId("nonce"),
    nonceHash: hashToken(nonce),
    sessionId: params.sessionId,
    userId: params.userId,
    organizationId: params.organizationId,
    expiresAt,
  });

  return { nonce, expiresAt };
}

export interface HandoffNonceRecord {
  sessionId: string;
  userId: string;
  organizationId: string;
  expiresAt: Date;
}

export async function peekHandoffNonce(nonce: string): Promise<HandoffNonceRecord | null> {
  if (!nonce || nonce.length < 16) return null;
  const [row] = await db
    .select()
    .from(manufacturerAuthNonces)
    .where(
      and(
        eq(manufacturerAuthNonces.nonceHash, hashToken(nonce)),
        isNull(manufacturerAuthNonces.consumedAt),
        gt(manufacturerAuthNonces.expiresAt, new Date())
      )
    )
    .limit(1);
  if (!row) return null;
  return {
    sessionId: row.sessionId,
    userId: row.userId,
    organizationId: row.organizationId,
    expiresAt: row.expiresAt,
  };
}

/** Atomically burns the nonce; a second call with the same value returns null. */
export async function consumeHandoffNonce(nonce: string): Promise<HandoffNonceRecord | null> {
  if (!nonce || nonce.length < 16) return null;
  const now = new Date();
  const [row] = await db
    .update(manufacturerAuthNonces)
    .set({ consumedAt: now })
    .where(
      and(
        eq(manufacturerAuthNonces.nonceHash, hashToken(nonce)),
        isNull(manufacturerAuthNonces.consumedAt),
        gt(manufacturerAuthNonces.expiresAt, now)
      )
    )
    .returning();
  if (!row) return null;
  return {
    sessionId: row.sessionId,
    userId: row.userId,
    organizationId: row.organizationId,
    expiresAt: row.expiresAt,
  };
}

// ---------------------------------------------------------------------------
// Audit log + guarded access
// ---------------------------------------------------------------------------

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
        { error: "Oturumunuz geçersiz veya süresi dolmuş. Lütfen tekrar giriş yapın.", code: "UNAUTHENTICATED" },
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
