import { NextRequest, NextResponse } from "next/server";
import {
  getRequestSessionWithSource,
  getRequestToken,
  isLocalRequest,
  isSecureRequest,
  sessionCookieOptions,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
} from "@/lib/auth/session";

/**
 * GET /api/manufacturer/auth/diag — non-secret diagnosis of the auth transport.
 * Handy when a preview/iframe appears to "lose" the session.
 */
export async function GET(req: NextRequest) {
  const token = getRequestToken(req);
  const resolved = await getRequestSessionWithSource(req);

  return NextResponse.json(
    {
      ok: true,
      service: "eximera-manufacturer-portal",
      node: process.version,
      transport: {
        cookieName: SESSION_COOKIE_NAME,
        cookieTtlSeconds: SESSION_TTL_SECONDS,
        tokenHeaders: ["Authorization: Bearer <token>", "X-Auth-Token: <token>"],
        cookieMode: sessionCookieOptions(req),
      },
      request: {
        host: req.headers.get("host"),
        forwardedHost: req.headers.get("x-forwarded-host"),
        forwardedProto: req.headers.get("x-forwarded-proto"),
        isLocal: isLocalRequest(req),
        isSecure: isSecureRequest(req),
        cookieHeaderPresent: Boolean(req.headers.get("cookie")),
        authHeaderPresent: Boolean(req.headers.get("authorization")),
        xAuthTokenPresent: Boolean(req.headers.get("x-auth-token")),
        tokenSource: token?.source ?? null,
      },
      session: resolved
        ? {
            authenticated: true,
            source: resolved.source,
            userId: resolved.auth.userId,
            organizationId: resolved.auth.organizationId,
            roleCode: resolved.auth.roleCode,
          }
        : { authenticated: false },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
