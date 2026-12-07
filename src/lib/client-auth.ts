"use client";

// ---------------------------------------------------------------------------
// Client-side auth transport
//
// Cookies are the primary identity carrier, but inside cross-site iframes
// (Arena preview, embedded panels, Safari) they can be blocked entirely.
// Login therefore also returns the raw session token; it is kept in
// localStorage and replayed as `Authorization: Bearer` + `X-Auth-Token`
// headers on every API call. The server accepts cookie -> Bearer -> X-Auth-Token.
// ---------------------------------------------------------------------------

export const SESSION_TOKEN_STORAGE_KEY = "eximera_mfg_token";

let memoryToken: string | null = null;

function canUseStorage(): boolean {
  try {
    return typeof window !== "undefined" && !!window.localStorage;
  } catch {
    return false;
  }
}

export function saveSessionToken(token: string | null | undefined): void {
  if (!token) return;
  memoryToken = token;
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
  } catch {
    /* storage disabled — memory fallback keeps the tab alive */
  }
}

export function getSessionToken(): string | null {
  if (memoryToken) return memoryToken;
  if (!canUseStorage()) return null;
  try {
    memoryToken = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
  } catch {
    memoryToken = null;
  }
  return memoryToken;
}

export function clearSessionToken(): void {
  memoryToken = null;
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * `fetch` with the session token attached. Signature-compatible with `fetch`,
 * so existing call sites only need the import swapped.
 */
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const token = getSessionToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("X-Auth-Token", token);
  }
  return fetch(input, {
    ...init,
    headers,
    credentials: init.credentials ?? "include",
    cache: init.cache ?? "no-store",
  });
}

/** Authenticated file download (blob + temporary <a download>). */
export async function downloadAuthenticated(path: string, filename?: string): Promise<void> {
  const res = await authFetch(path, { method: "GET" });
  if (!res.ok) {
    throw new Error(`İndirme başarısız (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get("content-disposition") || "";
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  const name = filename || (match ? decodeURIComponent(match[1]) : "indirilen-dosya");

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

/**
 * After login, protected pages are server-rendered from the session cookie.
 * If the browser refuses to store that cookie (third-party iframe), we mint a
 * one-shot handoff nonce and let /api/manufacturer/auth/claim set it during a
 * top-level navigation. Returns the URL to navigate to, or null.
 */
export async function requestHandoffUrl(nextPath: string): Promise<string | null> {
  try {
    const res = await authFetch("/api/manufacturer/auth/handoff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ next: nextPath }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: string };
    return data.url ?? null;
  } catch {
    return null;
  }
}
