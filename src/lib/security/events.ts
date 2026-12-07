import { db } from "@/db";
import { securityEvents } from "@/db/schema";
import { generateId, maskEmail } from "@/lib/security/crypto";

// ---------------------------------------------------------------------------
// Güvenlik olayları (Bölüm 26.15 security_events)
// audit_logs iş kayıtlarını tutar; burası SIEM/uyarı odaklı güvenlik akışıdır.
// ---------------------------------------------------------------------------

export type SecurityEventType =
  | "LOGIN_SUCCESS"
  | "LOGOUT"
  | "LOGIN_FAILED"
  | "LOGIN_LOCKED"
  | "RBAC_DENIED"
  | "IDOR_BLOCKED"
  | "INVALID_SIGNATURE"
  | "NONCE_REPLAY"
  | "RATE_LIMITED"
  | "INVITE_CREATED"
  | "INVITE_ACCEPTED"
  | "INVITE_REJECTED"
  | "INVITE_REVOKED"
  | "SESSION_REVOKED"
  | "PASSWORD_CHANGED"
  | "PASSWORD_POLICY_REJECTED"
  | "SETTINGS_UPDATED"
  | "USER_CREATED"
  | "USER_UPDATED"
  | "USER_DEACTIVATED"
  | "CROSS_ORIGIN_BLOCKED";

export type SecuritySeverity = "info" | "warning" | "critical";

const SEVERITY_RANK: Record<SecuritySeverity, number> = { info: 0, warning: 1, critical: 2 };

export async function logSecurityEvent(params: {
  eventType: SecurityEventType;
  severity?: SecuritySeverity;
  organizationId?: string | null;
  userId?: string | null;
  email?: string;
  ipAddress?: string;
  userAgent?: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(securityEvents).values({
      id: generateId("sec"),
      organizationId: params.organizationId ?? null,
      userId: params.userId ?? null,
      eventType: params.eventType,
      severity: params.severity ?? "info",
      ipAddress: (params.ipAddress ?? "").slice(0, 60),
      userAgent: (params.userAgent ?? "").slice(0, 250),
      emailMasked: params.email ? maskEmail(params.email) : "",
      details: sanitizeDetails(params.details ?? {}),
    });
  } catch {
    // Güvenlik günlüğü yazımı asla ana akışı düşürmez.
  }
}

// Loglara parola/token gibi sırların sızmasını engeller.
const REDACTED_KEYS = /(password|parola|token|secret|authorization|cookie|signature)/i;

function sanitizeDetails(details: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (REDACTED_KEYS.test(key)) {
      out[key] = "[redacted]";
      continue;
    }
    if (typeof value === "string" && value.length > 300) {
      out[key] = value.slice(0, 300) + "…";
      continue;
    }
    out[key] = value;
  }
  return out;
}

export function isAtLeast(severity: SecuritySeverity, threshold: SecuritySeverity): boolean {
  return SEVERITY_RANK[severity] >= SEVERITY_RANK[threshold];
}
