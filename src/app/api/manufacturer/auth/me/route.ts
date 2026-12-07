import { NextRequest, NextResponse } from "next/server";
import { getRequestSessionWithSource, sessionCookieOptions } from "@/lib/auth/session";

/**
 * GET/POST /api/manufacturer/auth/me
 * Session resolution order: cookie -> Authorization: Bearer -> X-Auth-Token.
 */
async function handle(req: NextRequest) {
  const resolved = await getRequestSessionWithSource(req);
  if (!resolved) {
    return NextResponse.json(
      { authenticated: false, code: "UNAUTHENTICATED" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      authenticated: true,
      authSource: resolved.source,
      user: resolved.auth,
      cookieMode: sessionCookieOptions(req),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
