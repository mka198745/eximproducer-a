import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import {
  getSecuritySettings,
  SETTING_DEFINITIONS,
  defaultSettings,
  updateSettings,
} from "@/lib/settings";
import { logSecurityEvent } from "@/lib/security/events";

// ---------------------------------------------------------------------------
// Organizasyon güvenlik/oturum ayarları (Bölüm 26.15 system_settings)
// GET  → tanımlar + etkin değerler (override'lar dahil)
// PATCH→ izin verilen anahtarlar güncellenir; reddedilenler raporlanır
// ---------------------------------------------------------------------------

const patchSchema = z.object({ updates: z.record(z.string(), z.unknown()) });

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "integration:read");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const [effective, overrides] = await Promise.all([
    getSecuritySettings(auth.organizationId),
    db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.organizationId, auth.organizationId)),
  ]);

  return NextResponse.json(
    {
      definitions: SETTING_DEFINITIONS,
      defaults: defaultSettings(),
      overrides: overrides.map((o) => ({
        key: o.key,
        value: o.value,
        updatedBy: o.updatedBy,
        updatedAt: o.updatedAt,
      })),
      effective,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "integration:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "`updates` nesnesi zorunludur." }, { status: 422 });
  }

  const entries = Object.entries(parsed.data.updates);
  if (entries.length === 0) {
    return NextResponse.json({ error: "Güncellenecek ayar bulunamadı." }, { status: 400 });
  }

  const result = await updateSettings({
    organizationId: auth.organizationId,
    updates: parsed.data.updates,
    updatedBy: auth.email,
  });

  if (Object.keys(result.applied).length === 0) {
    return NextResponse.json(
      {
        error: "Hiçbir ayar uygulanmadı (geçersiz anahtar veya aralık dışı değer).",
        rejected: result.rejected,
      },
      { status: 422 }
    );
  }

  const changed = Object.fromEntries(
    Object.entries(result.applied).map(([k, v]) => [k, { from: result.previous[k] ?? null, to: v }])
  );

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "SETTINGS_UPDATED",
    entityType: "system_settings",
    entityId: auth.organizationId,
    ipAddress: getClientIp(req),
    details: { changed },
    severity: "security",
  });
  await logSecurityEvent({
    eventType: "SETTINGS_UPDATED",
    severity: "info",
    organizationId: auth.organizationId,
    userId: auth.userId,
    email: auth.email,
    ipAddress: getClientIp(req),
    details: { changed, rejected: result.rejected },
  });

  const effective = await getSecuritySettings(auth.organizationId);
  return NextResponse.json({
    ok: true,
    applied: result.applied,
    rejected: result.rejected,
    effective,
  });
}
