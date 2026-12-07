import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { organizations, systemSettings } from "@/db/schema";

// ---------------------------------------------------------------------------
// Sistem ayarları (Bölüm 26.15 system_settings / Bölüm 30 güvenlik politikası)
//
// organizationId = null  → platform varsayılanı
// organizationId = <org>  → organizasyona özel override
// ---------------------------------------------------------------------------

export interface SettingDefinition {
  key: string;
  default: number | boolean | string;
  type: "number" | "boolean" | "string";
  min?: number;
  max?: number;
  nameTr: string;
  descriptionTr: string;
}

export const SETTING_DEFINITIONS: SettingDefinition[] = [
  {
    key: "session_ttl_days",
    default: 7,
    type: "number",
    min: 1,
    max: 30,
    nameTr: "Oturum ömrü (gün)",
    descriptionTr: "Yeni oluşturulan oturumların geçerlilik süresi.",
  },
  {
    key: "password_min_length",
    default: 10,
    type: "number",
    min: 8,
    max: 64,
    nameTr: "Minimum parola uzunluğu",
    descriptionTr: "Kayıt, davet kabulü ve parola değişiminde uygulanır.",
  },
  {
    key: "password_require_complexity",
    default: true,
    type: "boolean",
    nameTr: "Parola karmaşıklığı zorunlu",
    descriptionTr: "En az bir harf ve bir sayı/sembol içermesini zorunlu kılar.",
  },
  {
    key: "max_failed_logins",
    default: 8,
    type: "number",
    min: 3,
    max: 20,
    nameTr: "Kilit öncesi hatalı giriş",
    descriptionTr: "Bu sayıya ulaşıldığında hesap geçici olarak kilitlenir.",
  },
  {
    key: "lock_minutes",
    default: 10,
    type: "number",
    min: 1,
    max: 120,
    nameTr: "Hesap kilidi (dakika)",
    descriptionTr: "Hatalı giriş limiti aşıldığında uygulanan kilit süresi.",
  },
  {
    key: "invite_ttl_hours",
    default: 72,
    type: "number",
    min: 1,
    max: 168,
    nameTr: "Davet geçerliliği (saat)",
    descriptionTr: "Kullanıcı davet bağlantısının geçerlilik süresi.",
  },
  {
    key: "integration_nonce_ttl_seconds",
    default: 600,
    type: "number",
    min: 300,
    max: 3600,
    nameTr: "Entegrasyon nonce ömrü (sn)",
    descriptionTr: "EXIMERA CORE imzalı çağrılarında replay koruması penceresi.",
  },
];

export type SettingValue = number | boolean | string;
export type SettingsMap = Record<string, SettingValue>;

const DEFINITION_MAP = new Map(SETTING_DEFINITIONS.map((d) => [d.key, d]));

export function defaultSettings(): SettingsMap {
  const out: SettingsMap = {};
  for (const def of SETTING_DEFINITIONS) out[def.key] = def.default;
  return out;
}

function coerce(def: SettingDefinition, raw: unknown): SettingValue | undefined {
  if (def.type === "boolean") {
    if (typeof raw === "boolean") return raw;
    if (raw === "true" || raw === "1") return true;
    if (raw === "false" || raw === "0") return false;
    return undefined;
  }
  if (def.type === "number") {
    const num = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isFinite(num)) return undefined;
    if (def.min !== undefined && num < def.min) return undefined;
    if (def.max !== undefined && num > def.max) return undefined;
    return Math.round(num);
  }
  return typeof raw === "string" ? raw.slice(0, 500) : undefined;
}

/** Global varsayılanlar + organizasyon override'ları birleşik döner. */
export async function getSettings(organizationId?: string | null): Promise<SettingsMap> {
  const result = defaultSettings();
  try {
    const rows = await db
      .select()
      .from(systemSettings)
      .where(
        organizationId
          ? eq(systemSettings.organizationId, organizationId)
          : isNull(systemSettings.organizationId)
      );

    // Organizasyon satırları global satırları ezer.
    for (const row of rows) {
      const def = DEFINITION_MAP.get(row.key);
      if (!def) continue;
      const value = coerce(def, row.value);
      if (value !== undefined) result[row.key] = value;
    }
  } catch {
    // Ayarlar okunamazsa güvenli varsayılanlarla devam edilir.
  }
  return result;
}

/** Organizasyon ayarı yoksa platform varsayılanına düşer. */
export async function getSecuritySettings(organizationId?: string | null): Promise<SettingsMap> {
  const globalSettings = await getSettings(null);
  if (!organizationId) return globalSettings;
  const orgSettings = await getSettings(organizationId);
  return { ...globalSettings, ...orgSettings };
}

export async function updateSettings(params: {
  organizationId: string;
  updates: Record<string, unknown>;
  updatedBy: string;
}): Promise<{ applied: SettingsMap; rejected: string[] ; previous: SettingsMap }> {
  const rejected: string[] = [];
  const applied: SettingsMap = {};
  const previous = await getSecuritySettings(params.organizationId);

  for (const [key, raw] of Object.entries(params.updates)) {
    const def = DEFINITION_MAP.get(key);
    if (!def) {
      rejected.push(key);
      continue;
    }
    const value = coerce(def, raw);
    if (value === undefined) {
      rejected.push(key);
      continue;
    }

    const [existing] = await db
      .select({ id: systemSettings.id })
      .from(systemSettings)
      .where(and(eq(systemSettings.organizationId, params.organizationId), eq(systemSettings.key, key)))
      .limit(1);

    if (existing) {
      await db
        .update(systemSettings)
        .set({ value, updatedBy: params.updatedBy, updatedAt: new Date() })
        .where(eq(systemSettings.id, existing.id));
    } else {
      await db.insert(systemSettings).values({
        id: `set_${params.organizationId}_${key}`,
        organizationId: params.organizationId,
        key,
        value,
        descriptionTr: def.descriptionTr,
        updatedBy: params.updatedBy,
      });
    }
    applied[key] = value;
  }

  return { applied, rejected, previous };
}

export async function getOrganizationByCode(code: string) {
  const [org] = await db.select().from(organizations).where(eq(organizations.code, code)).limit(1);
  return org ?? null;
}
