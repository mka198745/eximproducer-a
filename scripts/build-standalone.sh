#!/usr/bin/env bash
# ------------------------------------------------------------------
# Passenger / CloudLinux 8 için Next.js standalone çıktısı üretir.
#   bash scripts/build-standalone.sh
#   → .next/standalone/server.js  (Passenger startup dosyası)
# ------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Bağımlılıklar zaten kurulu olmalı (npm ci). Build dev bağımlılıklarına ihtiyaç duyar.
echo "[build] Next.js standalone build"
NEXT_OUTPUT_STANDALONE=true npm run build

echo "[build] Statik varlıklar kopyalanıyor"
rm -rf .next/standalone/.next/static
cp -r .next/static .next/standalone/.next/static
if [ -d public ]; then
  rm -rf .next/standalone/public
  cp -r public .next/standalone/public
fi

# Özel dosya deposu uygulama köküne göre çözülür (process.cwd()/storage).
if [ -d storage ]; then
  mkdir -p .next/standalone/storage
  cp -r storage/. .next/standalone/storage/
fi

cat <<'EOF'

[build] Tamamlandı.
Passenger ayarları için docs/DEPLOYMENT-PASSENGER.md dosyasına bakın:
  DocumentRoot          .next/standalone/public
  PassengerAppRoot      .next/standalone
  PassengerStartupFile  server.js
EOF
