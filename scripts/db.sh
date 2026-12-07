#!/usr/bin/env bash
# ------------------------------------------------------------------
# EXIMERA Manufacturer Portal — local PostgreSQL provisioning
#
# The sandbox has no system-wide PostgreSQL, so this script provisions a
# self-contained cluster under .arena/ using the "pgserver" PyPI wheel
# (real PostgreSQL 16 binaries), then makes sure the app database exists.
#
# Idempotent: safe to run on every start.
# ------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PG_DIR="$ROOT/.arena/pg"
PG_DATA="$ROOT/.arena/pgdata"
PG_SOCK="$ROOT/.arena"
PG_PORT="${PG_PORT:-5432}"
PG_USER="${PG_USER:-postgres}"
DB_NAME="${DB_NAME:-app_db}"

mkdir -p "$ROOT/.arena"

# 1. PostgreSQL binaries (PyPI wheel) ---------------------------------
if [ ! -x "$PG_DIR/bin/postgres" ]; then
  echo "[db] PostgreSQL binaries not found — installing from PyPI (pgserver)…"
  if [ ! -x "$ROOT/.arena/pyenv/bin/python" ]; then
    python3 -m venv "$ROOT/.arena/pyenv"
  fi
  "$ROOT/.arena/pyenv/bin/pip" install --quiet --upgrade pgserver
  SRC="$("$ROOT/.arena/pyenv/bin/python" -c 'import pgserver,os;print(os.path.join(os.path.dirname(pgserver.__file__),"pginstall"))')"
  cp -a "$SRC" "$PG_DIR"
  # pgserver renames libpq with a hash suffix; recreate the expected name.
  HASHED_LIBPQ="$(ldd "$PG_DIR/bin/psql" | awk '/libpq-[0-9a-f]+\.so/ {print $1; exit}')"
  if [ -n "${HASHED_LIBPQ:-}" ] && [ ! -e "$PG_DIR/lib/$HASHED_LIBPQ" ]; then
    ln -sf libpq.so.5.16 "$PG_DIR/lib/$HASHED_LIBPQ"
  fi
  echo "[db] PostgreSQL installed at .arena/pg"
fi

export LD_LIBRARY_PATH="$PG_DIR/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

# 2. Cluster ----------------------------------------------------------
if [ ! -f "$PG_DATA/PG_VERSION" ]; then
  echo "[db] Initialising cluster…"
  "$PG_DIR/bin/initdb" -D "$PG_DATA" -U "$PG_USER" --auth=trust --encoding=UTF8 --locale=C >/dev/null
fi

# 3. Server -----------------------------------------------------------
if ! "$PG_DIR/bin/pg_isready" -h 127.0.0.1 -p "$PG_PORT" -q 2>/dev/null; then
  echo "[db] Starting PostgreSQL on 127.0.0.1:$PG_PORT …"
  "$PG_DIR/bin/pg_ctl" -D "$PG_DATA" -l "$ROOT/.arena/postgres.log" \
    -o "-p $PG_PORT -h 0.0.0.0 -k $PG_SOCK" -w start >/dev/null
fi

# 4. Database ---------------------------------------------------------
if ! "$PG_DIR/bin/psql" -h 127.0.0.1 -p "$PG_PORT" -U "$PG_USER" -d postgres \
     -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1; then
  echo "[db] Creating database $DB_NAME …"
  "$PG_DIR/bin/createdb" -h 127.0.0.1 -p "$PG_PORT" -U "$PG_USER" "$DB_NAME"
fi

echo "[db] Ready: postgresql://$PG_USER:$PG_USER@127.0.0.1:$PG_PORT/$DB_NAME"
