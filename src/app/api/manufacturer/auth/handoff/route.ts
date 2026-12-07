import { NextRequest, NextResponse } from "next/server";
import {
  HANDOFF_TTL_SECONDS,
  getRequestSession,
  getClientIp,
  mintHandoffNonce,
  writeAuditLog,
} from "@/lib/auth/session";

const DEFAULT_NEXT = "/uretici/panel/genel-bakis";

function sanitizeNext(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) {
    return DEFAULT_NEXT;
  }
  if (value.startsWith("/api/")) return DEFAULT_NEXT;
  return value;
}

/**
 * POST /api/manufacturer/auth/handoff  { next?: string }
 *
 * Mints a single-use 120s nonce bound to the current session. The returned URL
 * is a top-level navigation target that converts the nonce into a partitioned
 * session cookie — the escape hatch for browsers that block third-party
 * cookies inside iframes.
 */
export async function POST(req: NextRequest) {
  const auth = await getRequestSession(req);
  if (!auth) {
    return NextResponse.json(
      { error: "Geçersiz oturum.", code: "UNAUTHENTICATED" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let next = DEFAULT_NEXT;
  try {
    const body = (await req.json()) as { next?: string } | null;
    next = sanitizeNext(body?.next);
  } catch {
    /* optional body */
  }

  const { nonce, expiresAt } = await mintHandoffNonce({
    sessionId: auth.sessionId,
    userId: auth.userId,
    organizationId: auth.organizationId,
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "HANDOFF_NONCE_MINTED",
    entityType: "session",
    entityId: auth.sessionId,
    ipAddress: getClientIp(req),
    details: { next, ttlSeconds: HANDOFF_TTL_SECONDS },
  });

  const query = new URLSearchParams({ kt: nonce, next });
  return NextResponse.json(
    {
      ok: true,
      kt: nonce,
      expiresAt: expiresAt.toISOString(),
      ttlSeconds: HANDOFF_TTL_SECONDS,
      url: `/api/manufacturer/auth/claim?${query.toString()}`,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
