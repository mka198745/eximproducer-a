#!/usr/bin/env bash
# ------------------------------------------------------------------
# EXIMERA Manufacturer Portal — yedekleme (Master Prompt Bölüm 32)
#
# • PostgreSQL dökümü (custom format, pg_restore uyumlu)
# • storage/manufacturer (özel belgeler, sertifikalar, ürün dosyaları)
# • manifest.json: sha256, boyut, tablo sayıları
# • Saklama: 14 günlük, 8 haftalık (Pazar), 12 aylık (ayın 1'i)
#
# Kullanım:
#   npm run backup                 # ./backups/<UTC zaman damgası>/
#   BACKUP_DIR=/mnt/yedek npm run backup
# ------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BACKUP_ROOT="${BACKUP_DIR:-$ROOT/backups}"
DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:5432/app_db}"
PG_BIN="$ROOT/.arena/pg/bin"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="$BACKUP_ROOT/$TS"

mkdir -p "$DEST"

if [ -x "$PG_BIN/pg_dump" ]; then
  export LD_LIBRARY_PATH="$PG_BIN/../lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
  PG_DUMP="$PG_BIN/pg_dump"
  PSQL="$PG_BIN/psql"
else
  PG_DUMP="$(command -v pg_dump || true)"
  PSQL="$(command -v psql || true)"
fi

if [ -z "${PG_DUMP:-}" ]; then
  echo "[backup] pg_dump bulunamadı. PostgreSQL istemci araçlarını kurun." >&2
  exit 1
fi

echo "[backup] Veritabanı dökümü alınıyor…"
"$PG_DUMP" --format=custom --no-owner --no-privileges --file="$DEST/database.dump" "$DB_URL"

echo "[backup] Özel dosya deposu arşivleniyor…"
if [ -d "$ROOT/storage/manufacturer" ]; then
  tar -czf "$DEST/storage.tar.gz" -C "$ROOT" storage/manufacturer
else
  tar -czf "$DEST/storage.tar.gz" --files-from /dev/null
fi

TABLE_COUNTS="{}"
if [ -n "${PSQL:-}" ]; then
  TABLE_COUNTS="$("$PSQL" "$DB_URL" -tAc "
    select jsonb_object_agg(t, c) from (
      select 'organizations' t, count(*) c from organizations
      union all select 'users', count(*) from users
      union all select 'products', count(*) from products
      union all select 'purchase_orders', count(*) from purchase_orders
      union all select 'manufacturer_documents', count(*) from manufacturer_documents
      union all select 'stored_files', count(*) from stored_files
      union all select 'ai_rules', count(*) from ai_rules
      union all select 'audit_logs', count(*) from audit_logs
    ) s;" 2>/dev/null || echo '{}')"
fi

cat > "$DEST/manifest.json" <<EOF
{
  "portal": "EXIMERA Manufacturer Portal",
  "createdAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "database": {
    "format": "postgresql-custom",
    "sha256": "$(sha256sum "$DEST/database.dump" | awk '{print $1}')",
    "sizeBytes": $(stat -c%s "$DEST/database.dump")
  },
  "storage": {
    "sha256": "$(sha256sum "$DEST/storage.tar.gz" | awk '{print $1}')",
    "sizeBytes": $(stat -c%s "$DEST/storage.tar.gz")
  },
  "tableCounts": ${TABLE_COUNTS:-{\}},
  "retention": { "daily": 14, "weekly": 8, "monthly": 12 }
}
EOF

# --- Saklama politikası -----------------------------------------------------
prune() { # $1 = dir, $2 = keep
  local dir="$1" keep="$2"
  [ -d "$dir" ] || return 0
  local excess
  excess=$(ls -1 "$dir" 2>/dev/null | sort | head -n -"$keep" || true)
  for d in $excess; do rm -rf "${dir:?}/$d"; done
}

if [ "$(date -u +%u)" = "7" ]; then
  mkdir -p "$BACKUP_ROOT/weekly"
  cp -al "$DEST" "$BACKUP_ROOT/weekly/$TS" 2>/dev/null || cp -a "$DEST" "$BACKUP_ROOT/weekly/$TS"
  prune "$BACKUP_ROOT/weekly" 8
fi
if [ "$(date -u +%d)" = "01" ]; then
  mkdir -p "$BACKUP_ROOT/monthly"
  cp -al "$DEST" "$BACKUP_ROOT/monthly/$TS" 2>/dev/null || cp -a "$DEST" "$BACKUP_ROOT/monthly/$TS"
  prune "$BACKUP_ROOT/monthly" 12
fi
prune "$BACKUP_ROOT" 14

echo "[backup] Tamamlandı: $DEST"
du -sh "$DEST"
