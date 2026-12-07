import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  getRequestToken,
  getRequestSession,
  revokeSession,
  revokeSessionByToken,
  writeAuditLog,
} from "@/lib/auth/session";

/**
 * POST /api/manufacturer/auth/logout
 * Revokes the session referenced by the cookie AND any token sent through the
 * Authorization / X-Auth-Token headers or the JSON body.
 */
export async function POST(req: NextRequest) {
  const auth = await getRequestSession(req);
  const tokens = new Set<string>();

  const headerToken = getRequestToken(req);
  if (headerToken) tokens.add(headerToken.token);
  if (auth) {
    // Cookie-based session id is authoritative when present.
    await revokeSession(auth.sessionId);
  }

  try {
    const body = (await req.json()) as { token?: string } | null;
    if (body?.token) tokens.add(body.token);
  } catch {
    /* body is optional */
  }

  for (const token of tokens) {
    await revokeSessionByToken(token);
  }

  if (auth) {
    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "LOGOUT",
      entityType: "session",
      entityId: auth.sessionId,
      details: { revokedTokens: tokens.size },
    });
  }

  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res, req);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
