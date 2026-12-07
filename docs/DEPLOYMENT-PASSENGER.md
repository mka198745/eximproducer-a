# CloudLinux 8 + Passenger dağıtım rehberi

Master Prompt Bölüm 4 ve FAZ 10 gereksinimleri: Node.js üzerinde çalışan, glibc 2.28
(CloudLinux 8) uyumlu, ayrı Python/Docker/Redis servisi gerektirmeyen standalone dağıtım.

> Node.js 20 LTS veya 22 LTS önerilir (glibc ≥ 2.28 gerekir; CloudLinux 8 uyumlu).
> Bu depo Node 22 ile doğrulandı.

---

## 1. Sunucu hazırlığı

```bash
# cPanel → "Setup Node.js App" veya komut satırı:
cloudlinux-selector install --interpreter nodejs --version 22 --json

# Uygulama kökü
mkdir -p ~/eximera-manufacturer && cd ~/eximera-manufacturer
git clone <repo-url> .
```

## 2. Ortam değişkenleri

`~/eximera-manufacturer/.env`:

```env
DATABASE_URL=postgresql://USER:PASS@127.0.0.1:5432/eximera_manufacturer
EXIMERA_CORE_HMAC_SECRET=<openssl rand -hex 32>
# HTTPS arkasında otomatik (x-forwarded-proto); zorlamak gerekirse:
# COOKIE_SECURE=true
PORT=3000
```

> ⚠️ Üretimde `COOKIE_SECURE=false` **kullanmayın**: preview/localhost dışında çerez
> `SameSite=None; Secure; Partitioned` olarak yazılır ve HTTPS zorunludur.

## 3. Veritabanı

```bash
npx drizzle-kit push --config=drizzle.config.json
npx tsx src/db/seed.ts          # yalnızca ilk kurulumda (demo veri)
```

MySQL/SQLite hedefi için: `src/lib/manufacturer-db/adapter.ts` blueprint'i ve
`/api/manufacturer/integration?export=backup` taşınabilir JSON dışa aktarımını kullanın.

## 4. Build

```bash
bash scripts/build-standalone.sh
```

Çıktı: `.next/standalone/server.js` (+ `.next/static`, `public`, `storage` kopyalanır).

## 5. Passenger yapılandırması

`~/eximera-manufacturer/passenger_wsgi.py` yerine **Node** modu kullanılır.
cPanel Node.js Selector ile:

| Ayar | Değer |
| --- | --- |
| Application root | `~/eximera-manufacturer` |
| Application URL | `manufacturer.example.com` |
| Application startup file | `.next/standalone/server.js` |
| Passenger log file | `~/logs/manufacturer.log` |
| Environment | `NODE_ENV=production` |

Manuel (vhost içi) örnek:

```apache
PassengerAppRoot /home/USER/eximera-manufacturer/.next/standalone
PassengerBaseURI /
PassengerNodejs /home/USER/nodevenv/eximera-manufacturer/22/bin/node
PassengerStartupFile server.js
PassengerAppType node
PassengerRestartDir /home/USER/eximera-manufacturer/tmp
SetEnv NODE_ENV production
SetEnv PORT 3000
```

> `storage/` klasörü uygulama kökünde (`process.cwd()`) aranır. Standalone çalışırken
> `PassengerAppRoot` altındaki `storage/` dizini kullanılır; kalıcı ve yedeklenen bir
> konum olduğundan emin olun (bkz. `scripts/backup.sh`).

## 6. İlk çalıştırma kontrolü

```bash
curl -s https://manufacturer.example.com/api/health          # {"ok":true}
curl -s https://manufacturer.example.com/api/manufacturer/auth/diag | jq
```

`diag` çıktısında `transport.cookieMode.sameSite` değeri HTTPS'te `none`,
`partitioned: true` olmalıdır.

## 7. Yedekleme (cron)

```cron
# Günlük 02:10 UTC — 14 günlük / 8 haftalık / 12 aylık saklama
10 2 * * * cd /home/USER/eximera-manufacturer && BACKUP_DIR=/home/USER/backups npm run backup >> /home/USER/logs/backup.log 2>&1
```

Geri yükleme (önce otomatik pre-restore yedeği alır):

```bash
bash scripts/restore.sh /home/USER/backups/20261207T021000Z --yes
```

## 8. Güncelleme (zero-downtime yaklaşımı)

```bash
git pull
npm ci
bash scripts/build-standalone.sh
touch tmp/restart.txt          # Passenger yeniden başlatır
```

## 9. Sorun giderme

| Belirti | Olası neden | Çözüm |
| --- | --- | --- |
| 503 / Passenger "app not running" | startup dosyası yolu | `PassengerStartupFile .next/standalone/server.js` |
| Giriş sonrası tekrar login | çerez Secure/SameSite | HTTPS + `x-forwarded-proto` başlığı; `COOKIE_SECURE` zorlaması |
| `DATABASE_URL is required` | .env okunmuyor | Passenger env veya sistemdə env export |
| Belge indirme 401 | token/çerez taşınmıyor | `authFetch` kullanan istemci sürümü deploy edildi mi? |
| `fonts.googleapis.com` hatası | build sırasında internet yok | Fontlar self-host (`src/app/fonts`) — bu depoda mevcut |
