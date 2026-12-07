#!/usr/bin/env bash
# ------------------------------------------------------------------
# EXIMERA Manufacturer Portal — geri yükleme (Master Prompt Bölüm 32)
#
# Kullanım:
#   bash scripts/restore.sh backups/20261207T120000Z --yes
#
# Güvenlik: geri yüklemeden önce otomatik "pre-restore" yedeği alınır.
# ------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SRC="${1:-}"
CONFIRM="${2:-}"

if [ -z "$SRC" ] || [ ! -d "$SRC" ]; then
  echo "Kullanım: bash scripts/restore.sh <yedek-klasörü> --yes" >&2
  exit 1
fi
if [ "$CONFIRM" != "--yes" ]; then
  echo "Bu işlem mevcut veritabanını ve dosya deposunu değiştirecek." >&2
  echo "Onaylamak için komutu --yes ile tekrar çalıştırın." >&2
  exit 1
fi

DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:5432/app_db}"
PG_BIN="$ROOT/.arena/pg/bin"
if [ -x "$PG_BIN/pg_restore" ]; then
  export LD_LIBRARY_PATH="$PG_BIN/../lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
  PG_RESTORE="$PG_BIN/pg_restore"
else
  PG_RESTORE="$(command -v pg_restore || true)"
fi
if [ -z "${PG_RESTORE:-}" ]; then
  echo "[restore] pg_restore bulunamadı." >&2
  exit 1
fi

echo "[restore] Mevcut durum yedekleniyor (pre-restore)…"
BACKUP_DIR="$ROOT/backups/pre-restore-$(date -u +%Y%m%dT%H%M%SZ)" bash scripts/backup.sh >/dev/null || \
  echo "[restore] Uyarı: pre-restore yedeği alınamadı, devam ediliyor."

echo "[restore] Veritabanı geri yükleniyor: $SRC/database.dump"
"$PG_RESTORE" --clean --if-exists --no-owner --no-privileges --dbname "$DB_URL" "$SRC/database.dump"

echo "[restore] Dosya deposu geri yükleniyor…"
if [ -f "$SRC/storage.tar.gz" ]; then
  tar -xzf "$SRC/storage.tar.gz" -C "$ROOT"
fi

echo "[restore] Tamamlandı. Doğrulama için: curl -s \$BASE_URL/api/health"
