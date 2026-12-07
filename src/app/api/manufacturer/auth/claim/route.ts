import { NextRequest, NextResponse } from "next/server";
import {
  attachSessionCookie,
  consumeHandoffNonce,
  getClientIp,
  getRequestOrigin,
  getRequestToken,
  getRequestSession,
  resolveSessionById,
  resolveSessionFromToken,
  rotateSessionToken,
  type AuthContext,
  writeAuditLog,
} from "@/lib/auth/session";

const DEFAULT_NEXT = "/uretici/panel/genel-bakis";

function sanitizeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/api/")) {
    return DEFAULT_NEXT;
  }
  return value;
}

/**
 * GET /api/manufacturer/auth/claim?kt=<nonce>&next=/uretici/panel/...
 *
 * Purpose-built for cookie-blocked iframes: consumes the single-use handoff
 * nonce, rotates the session into a fresh token, writes it as a
 * SameSite=None; Secure; Partitioned cookie and redirects into the protected
 * area with a clean URL.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const kt = searchParams.get("kt");
  const next = sanitizeNext(searchParams.get("next"));
  const origin = getRequestOrigin(req);

  let auth: AuthContext | null = null;

  if (kt) {
    const nonce = await consumeHandoffNonce(kt);
    if (nonce) {
      auth = await resolveSessionById(nonce.sessionId);
    }
  }

  if (!auth) {
    // Fallback: explicit token in query/header.
    const tokenParam = searchParams.get("token");
    const headerToken = getRequestToken(req)?.token;
    auth = await resolveSessionFromToken(tokenParam || headerToken || undefined);
  }

  if (!auth) {
    const failUrl = new URL("/uretici/giris", origin);
    failUrl.searchParams.set("hata", "oturum");
    return NextResponse.redirect(failUrl, { status: 303 });
  }

  const rotated = await rotateSessionToken(auth, {
    ipAddress: getClientIp(req),
    userAgent: req.headers.get("user-agent") ?? "",
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: kt ? "HANDOFF_CLAIMED" : "SESSION_ROTATED",
    entityType: "session",
    entityId: rotated.sessionId,
    ipAddress: getClientIp(req),
    details: { next, via: kt ? "kt" : "token" },
  });

  // Token handed to the client through the URL fragment (never sent to the
  // server, never logged) so header-based calls survive a dropped cookie.
  const redirectUrl = new URL(next, origin);
  redirectUrl.hash = `exm_token=${encodeURIComponent(rotated.token)}`;
  const res = NextResponse.redirect(redirectUrl, { status: 303 });
  attachSessionCookie(res, rotated.token, rotated.expiresAt, req);
  // Exposed to the client so header-based calls survive if the cookie is still
  // dropped by the browser (read by the panel bootstrap script).
  res.headers.set("X-Session-Token", rotated.token);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Auth-Source", "handoff");
  return res;
}
