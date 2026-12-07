import { NextRequest, NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// CSRF / same-origin guard (Master Prompt Bölüm 30)
//
// State-changing API calls must originate from the portal itself. Cookies are
// SameSite=None + Partitioned for iframe previews, so the browser no longer
// enforces this for us — the check below restores it:
//   * explicit Origin header is compared against the Host the request arrived on
//   * Sec-Fetch-Site: cross-site is rejected when no Origin is present
//   * the server-to-server integration endpoint is exempt when it carries the
//     HMAC signature header (timestamp + nonce + idempotency are verified there)
// ---------------------------------------------------------------------------

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SAFE_FETCH_SITES = new Set(["same-origin", "same-site", "none"]);

function forbidden(reason: string) {
  return NextResponse.json(
    {
      error: "Güvenlik hatası: istek kaynağı doğrulanamadı (CSRF koruması).",
      code: "CROSS_ORIGIN_BLOCKED",
      reason,
    },
    { status: 403, headers: { "Cache-Control": "no-store" } }
  );
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (!pathname.startsWith("/api/") || !MUTATING_METHODS.has(req.method)) {
    return NextResponse.next();
  }

  // Signed EXIMERA CORE callbacks are machine-to-machine: no browser Origin.
  if (pathname.startsWith("/api/manufacturer/integration") && req.headers.get("x-eximera-signature")) {
    return NextResponse.next();
  }

  const expectedHost = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const origin = req.headers.get("origin");
  const fetchSite = (req.headers.get("sec-fetch-site") || "").toLowerCase();

  if (!origin) {
    if (fetchSite && !SAFE_FETCH_SITES.has(fetchSite)) {
      return forbidden(`sec-fetch-site=${fetchSite}`);
    }
    return NextResponse.next();
  }

  let originHost = "";
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return forbidden("invalid-origin");
  }

  if (!expectedHost || originHost !== expectedHost) {
    return forbidden(`origin=${originHost} host=${expectedHost || "unknown"}`);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
