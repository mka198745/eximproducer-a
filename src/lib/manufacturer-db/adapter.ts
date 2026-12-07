// Portable Database Adapter Metadata & SQLite/MySQL Transition Blueprint (Section 27)
// Active runtime uses the platform-managed PostgreSQL database via Drizzle ORM (`@/db`),
// while keeping all queries strictly ANSI/Drizzle-portable (zero vendor-locked SQL in business logic)
// so deployment to standalone SQLite (`data/eximera-manufacturer.db` + WAL) or MySQL 8 requires only adapter swap.

export const MANUFACTURER_DB_CONFIG = {
  portalName: "EXIMERA Manufacturer & Product Supplier Portal",
  portalIsolation: "STRICT_INDEPENDENT_SCHEMA",
  activeDialect: "postgresql" as const,
  sqliteTarget: {
    filePath: "data/eximera-manufacturer.db",
    driver: "better-sqlite3",
    pragmas: [
      "PRAGMA journal_mode = WAL;",
      "PRAGMA busy_timeout = 5000;",
      "PRAGMA foreign_keys = ON;",
      "PRAGMA synchronous = NORMAL;",
    ],
  },
  mysqlTarget: {
    driver: "mysql2",
    charset: "utf8mb4",
    collation: "utf8mb4_unicode_ci",
    engine: "InnoDB",
  },
  excludedPortals: [
    "Freight Forwarder Portal",
    "Insurance Agency Portal",
    "Inspection & Survey Portal",
    "Customs Broker Portal",
    "Laboratory & Certification Portal",
    "Warehouse & Logistics Service Portal",
  ],
  backupPolicy: {
    dailyRetentionDays: 14,
    weeklyRetentionWeeks: 8,
    monthlyRetentionMonths: 12,
    includes: [
      "Veritabanı snapshot (SQLite WAL / PostgreSQL dump / JSON export)",
      "storage/manufacturer/organizations/* (özel belgeler ve sertifikalar)",
      "AI Knowledge Base ve Kural Motoru versiyonları",
      "Sistem ayarları ve denetim logları (audit_logs)",
    ],
  },
};

export function formatCurrency(amount: number, currency = "USD"): string {
  const symbol = currency === "EUR" ? "€" : currency === "TRY" ? "₺" : "$";
  return `${symbol}${amount.toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(value: number, decimals = 0): string {
  return value.toLocaleString("tr-TR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function daysUntil(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((target.getTime() - todayUtc) / (1000 * 60 * 60 * 24));
}

export function formatDateTr(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return "—";
  const d = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}
