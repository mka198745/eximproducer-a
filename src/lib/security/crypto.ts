import crypto from "crypto";
import { SENSITIVE_FORBIDDEN_FIELDS } from "./rbac";

const SCRYPT_KEYLEN = 64;

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(10).toString("hex")}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexKey] = parts;
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const storedBuf = Buffer.from(hexKey, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// HMAC-SHA256 verification for EXIMERA CORE <-> Manufacturer Portal API integration
const DEFAULT_INTEGRATION_SECRET = "eximera-mfg-portal-dev-hmac-secret-v1";

export function getIntegrationSecret(): string {
  return process.env.EXIMERA_CORE_HMAC_SECRET || DEFAULT_INTEGRATION_SECRET;
}

export function signCorePayload(timestamp: string, nonce: string, body: string): string {
  return crypto
    .createHmac("sha256", getIntegrationSecret())
    .update(`${timestamp}.${nonce}.${body}`)
    .digest("hex");
}

export function verifyCoreSignature(
  timestamp: string,
  nonce: string,
  body: string,
  providedSig: string
): { valid: boolean; reason?: string } {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) {
    return { valid: false, reason: "Geçersiz zaman damgası (timestamp)." };
  }
  const driftMs = Math.abs(Date.now() - ts);
  if (driftMs > 5 * 60 * 1000) {
    return { valid: false, reason: "İstek zaman aşımına uğramış (replay koruması: ±5 dk)." };
  }
  if (!nonce || nonce.length < 8) {
    return { valid: false, reason: "Geçersiz nonce değeri." };
  }
  const expected = signCorePayload(timestamp, nonce, body);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(providedSig.replace(/^sha256=/, ""), "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: "HMAC-SHA256 imza doğrulaması başarısız." };
  }
  return { valid: true };
}

// Strict EXIMERA Anonymization Filter: strips end-buyer identity, EXIMERA sales price, margin & other suppliers
export function stripForbiddenCommercialFields<T extends Record<string, unknown>>(
  input: T
): { sanitized: Record<string, unknown>; stripped: string[] } {
  const forbiddenSet = new Set<string>(SENSITIVE_FORBIDDEN_FIELDS);
  const stripped: string[] = [];
  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(input)) {
    const lower = key.toLowerCase();
    if (
      forbiddenSet.has(key) ||
      lower.includes("buyer") ||
      lower.includes("alici") ||
      lower.includes("margin") ||
      lower.includes("kar_marj") ||
      lower.includes("salesprice") ||
      lower.includes("sales_price") ||
      lower.includes("satis_fiyat") ||
      lower.includes("competitor")
    ) {
      stripped.push(key);
      continue;
    }
    sanitized[key] = value;
  }

  return { sanitized, stripped };
}

// Lightweight in-memory rate limiter for auth & integration APIs
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, retryAfterSec: 0 };
  }
  if (bucket.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000),
    };
  }
  bucket.count += 1;
  return { allowed: true, remaining: maxRequests - bucket.count, retryAfterSec: 0 };
}

export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!user || !domain) return "***";
  const prefix = user.slice(0, 2);
  return `${prefix}${"*".repeat(Math.max(2, user.length - 2))}@${domain}`;
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",;\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
