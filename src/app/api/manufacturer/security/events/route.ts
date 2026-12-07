import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { securityEvents } from "@/db/schema";
import { getRequestSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/security/rbac";

// ---------------------------------------------------------------------------
// Güvenlik olayları akışı (Bölüm 26.15 security_events / Bölüm 30 audit)
// Yetki: users:read (kullanıcı yönetimi) veya integration:read (sistem/ayar)
// ---------------------------------------------------------------------------

const SEVERITIES = new Set(["info", "warning", "critical"]);

export async function GET(req: NextRequest) {
  const auth = await getRequestSession(req);
  if (!auth) {
    return NextResponse.json({ error: "Oturum gerekli.", code: "UNAUTHENTICATED" }, { status: 401 });
  }
  if (!hasPermission(auth.permissions, "users:read") && !hasPermission(auth.permissions, "integration:read")) {
    return NextResponse.json(
      { error: "Güvenlik olaylarını görüntüleme yetkiniz yok.", code: "FORBIDDEN_ROLE" },
      { status: 403 }
    );
  }

  const params = req.nextUrl.searchParams;
  const limit = Math.min(200, Math.max(1, Number(params.get("limit") ?? 100)));
  const severityParam = params.get("severity");
  const typeParam = params.get("type");
  const daysParam = Math.min(90, Math.max(1, Number(params.get("days") ?? 30)));
  const since = new Date(Date.now() - daysParam * 24 * 60 * 60 * 1000);

  const conditions = [eq(securityEvents.organizationId, auth.organizationId), gte(securityEvents.createdAt, since)];
  if (severityParam && SEVERITIES.has(severityParam)) {
    conditions.push(eq(securityEvents.severity, severityParam));
  }
  if (typeParam) {
    conditions.push(eq(securityEvents.eventType, typeParam.toUpperCase()));
  }

  const rows = await db
    .select()
    .from(securityEvents)
    .where(and(...conditions))
    .orderBy(desc(securityEvents.createdAt))
    .limit(limit);

  const all = await db
    .select({
      eventType: securityEvents.eventType,
      severity: securityEvents.severity,
      createdAt: securityEvents.createdAt,
    })
    .from(securityEvents)
    .where(and(eq(securityEvents.organizationId, auth.organizationId), gte(securityEvents.createdAt, since)));

  const last24h = all.filter((e) => e.createdAt.getTime() >= Date.now() - 24 * 60 * 60 * 1000);
  const bySeverity = { info: 0, warning: 0, critical: 0 } as Record<string, number>;
  for (const e of all) bySeverity[e.severity] = (bySeverity[e.severity] ?? 0) + 1;

  const byType = new Map<string, number>();
  for (const e of all) byType.set(e.eventType, (byType.get(e.eventType) ?? 0) + 1);

  return NextResponse.json(
    {
      events: rows,
      summary: {
        windowDays: daysParam,
        total: all.length,
        last24h: last24h.length,
        criticalLast24h: last24h.filter((e) => e.severity === "critical").length,
        bySeverity,
        byType: Array.from(byType.entries())
          .map(([type, count]) => ({ type, count }))
          .sort((a, b) => b.count - a.count),
      },
      filters: { limit, days: daysParam, severity: severityParam ?? null, type: typeParam ?? null },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
