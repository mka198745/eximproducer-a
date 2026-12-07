# EXIMERA Supply Chain — Üretici Portalı

Kapalı devre kurumsal üretici yönetim portalı (Next.js 16 · React 19 · Drizzle ORM · PostgreSQL).

Bu depo, `eximera-manufacturer-portal-development.zip` içeriğinin açılmış, çalışır ve
deploy edilmiş halidir.

---

## Çalışan kurulum (bu depoda)

| Bileşen | Durum |
| --- | --- |
| Uygulama | `next start` — `0.0.0.0:3000` (production build) |
| Veritabanı | PostgreSQL 16 — `127.0.0.1:5432`, veritabanı `app_db` |
| Şema | `drizzle-kit push` ile uygulandı |
| Demo veri | `src/db/seed.ts` çalıştırıldı (2 organizasyon, sipariş/finans/kalite/AI verileri) |
| Fontlar | `next/font/local` ile self-host (Google Fonts'a çıkış gerekmez) |

### Demo giriş bilgileri

Şifre (tüm demo kullanıcılar): **`Eximera2025!`**

| E-posta | Rol |
| --- | --- |
| `sahip@anadolucelik.com.tr` | Firma Sahibi / Yönetici (tam yetki) |
| `satis@anadolucelik.com.tr` | Satış Müdürü |
| `uretim@anadolucelik.com.tr` | Üretim Müdürü |
| `kalite@anadolucelik.com.tr` | Kalite Güvence Müdürü |
| `finans@anadolucelik.com.tr` | Finans Müdürü |
| `sahip@egepolimer.com.tr` | İkinci organizasyon sahibi (veri izolasyonu testi) |

Giriş sayfası: `/uretici/giris` · Panel: `/uretici/panel/genel-bakis` · Kayıt: `/uretici/kayit` · Sağlık: `/api/health`

---

## Sıfırdan ayağa kaldırma

```bash
npm install          # bağımlılıklar
cp .env.example .env # DATABASE_URL / EXIMERA_CORE_HMAC_SECRET / COOKIE_SECURE
npm run db:setup     # Postgres'i kur+başlat, şemayı uygula, demo veriyi yükle
npm run build        # production derleme
npm run start -- -H 0.0.0.0 -p 3000
```

Faydalı komutlar:

```bash
npm run db          # yalnızca veritabanını kur/başlat (idempotent)
npm run db:push     # Drizzle şemasını uygula
npm run db:seed     # demo veriyi (yeniden) yükle
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
```

## Ortam değişkenleri

| Değişken | Açıklama |
| --- | --- |
| `DATABASE_URL` | PostgreSQL bağlantı adresi. `drizzle.config.json` içindeki adresle aynı olmalı. |
| `EXIMERA_CORE_HMAC_SECRET` | Entegrasyon imzaları için gizli anahtar (`openssl rand -hex 32`). |
| `COOKIE_SECURE` | HTTPS arkasında `true`, düz HTTP (yerel/önizleme) ortamında `false`. |

> Not: `COOKIE_SECURE=false` olmadan düz HTTP önizlemede oturum çerezi tarayıcıya yazılmaz ve giriş sonsuz döngüye girer.

## Yerel PostgreSQL hakkında

Sandbox imajında sistem PostgreSQL'i bulunmadığı için `scripts/db.sh` gerçek PostgreSQL 16
ikililerini PyPI'daki `pgserver` wheel'inden `.arena/pg` altına kurar ve veri klasörünü
`.arena/pgdata` içinde tutar. Bu klasörler `.gitignore` kapsamındadır (kalıcı veri depoda tutulmaz).
Kendi sunucunuzda sistem PostgreSQL'i varsa yalnızca `DATABASE_URL` verip `npm run db:push && npm run db:seed`
çalıştırmanız yeterlidir.

## Yapılan deploy düzeltmeleri

1. Proje arşivi depo köküne açıldı.
2. `next/font/google` bağımlılığı kaldırıldı: fontlar Fontsource'tan alınıp `src/app/fonts` altında
   self-host edildi (build ortamı `fonts.googleapis.com`'a erişemediği için build kırılıyordu).
3. `.env` / `.env.example` ve `.gitignore` eklendi.
4. `scripts/db.sh` + `db:*` npm komutları ile tekrarlanabilir veritabanı kurulumu eklendi.

---

## Kimlik doğrulama mimarisi (revize edildi)

Önizleme/iframe ortamlarında girişin "çalışmıyor" görünmesinin kök nedeni, oturum çerezini
`SameSite=Lax` olarak yazan eski akıştı: çerez üçüncü taraf iframe içinde hiç gönderilmiyor,
panel sürekli `/uretici/giris`'e geri atıyordu. Yeni akış:

### Katmanlar

| Dosya | İşlev |
| --- | --- |
| `src/lib/password.ts` | scrypt + tuz + `timingSafeEqual`; format `scrypt$salt$hash`. Eski `scrypt:salt:hash` kayıtları doğrulanır ve girişte otomatik yükseltilir. Bilinmeyen e-posta için sahte scrypt turu (zamanlama sızıntısı yok). |
| `src/lib/auth/session.ts` | DB tabanlı oturum (DB'de yalnız `sha256(token)`), token zinciri, çerez politikası, 120 sn'lik tek kullanımlık handoff nonce'ları, audit log, `requireAuth`. |
| `src/lib/client-auth.ts` | `authFetch` (token'ı `Authorization: Bearer` + `X-Auth-Token` olarak ekler), `saveSessionToken/getSessionToken/clearSessionToken`, `downloadAuthenticated`, `requestHandoffUrl`. |
| `src/components/ui/AuthDownloadLink.tsx` | Rapor/evrak indirmeleri için token'lı indirme bağlantısı (`<a href="/api/...">` yerine). |
| `src/db/schema.ts` | `user_sessions` + yeni `manufacturer_auth_nonces` (tek kullanımlık handoff jetonları). |

### Çerez stratejisi

| Ortam | Çerez |
| --- | --- |
| `https` (önizleme/production) | `HttpOnly; SameSite=None; Secure; Partitioned` (CHIPS) — iframe içinde çalışır |
| `localhost` / düz http | `HttpOnly; SameSite=Lax` |

`COOKIE_SECURE` yalnızca zorlamak için kullanılır; normalde `x-forwarded-proto`'dan otomatik algılanır.

### Uçlar

| Uç | İşlev |
| --- | --- |
| `POST /api/manufacturer/auth/login` | Doğrulama → oturum → çerez **+** gövdede `token` / `expiresAt` |
| `POST /api/manufacturer/auth/logout` | Çerez, `Authorization` ve `X-Auth-Token` token'larının tümünü iptal eder |
| `GET/POST /api/manufacturer/auth/me` | Kimliği çerez → Bearer → `X-Auth-Token` sırasıyla çözer, `authSource` döner |
| `POST /api/manufacturer/auth/handoff` | 120 sn ömürlü tek kullanımlık `kt` üretir (iframe'de çerez engelliyse) |
| `GET /api/manufacturer/auth/claim?kt=…&next=…` | `kt`'yi tüketir, oturumu döndürür, bölümlenmiş çerezi yazar ve panele yönlendirir |
| `POST /api/manufacturer/auth/change-password` | Mevcut parolayı doğrular, yeni scrypt özeti yazar, diğer oturumları iptal eder |
| `POST /api/manufacturer/auth/register` | Kayıt + otomatik giriş (çerez + `token`) |
| `GET /api/manufacturer/auth/diag` | Gizli bilgi içermeyen oturum/çerez tanısı (hangi taşıyıcıdan çözüldüğü dahil) |

### Giriş akışı

```
POST /api/manufacturer/auth/login {email, password}
  → 401 INVALID_CREDENTIALS | 403 ACCOUNT_DISABLED | 423 ACCOUNT_LOCKED
  → 8 hatalı denemede 10 dk kilit (failed_login_count / locked_until)
  → oturum: random token (DB'de sha256) + 7 gün TTL
  → Set-Cookie: eximera_mfg_session=… (yukarıdaki politika)
  → { user, token, expiresAt }

Tarayıcı iframe içindeyse: POST /handoff → GET /claim?kt=…
  → çerez yazılır, token URL fragment'ı (#exm_token=…, sunucuya gitmez) ile istemciye verilir
```

Sonraki tüm API çağrıları `authFetch` ile gider; sunucu token'ları sırayla dener, dolayısıyla
bayat bir localStorage token'ı geçerli çerezi maskeleyemez.

### Bilinen davranış

- Safari gibi üçüncü taraf çerezleri tamamen engelleyen tarayıcılarda bile API çağrıları çalışır
  (başlık token'ı). Panel sayfaları sunucu tarafında çerezle render edildiği için o tarayıcılarda
  tam sayfa gezinme sınırlı olabilir.
- `X-Frame-Options` kaldırıldı; iframe politikası `Content-Security-Policy: frame-ancestors` ile
  yalnızca kendi origin + önizleme alan adlarına izin verecek şekilde tanımlandı.

---

## Faz durumu ve operasyon komutları

Master prompt'un fazlarına göre ayrıntılı denetim: **[docs/FAZ-DURUM-RAPORU.md](docs/FAZ-DURUM-RAPORU.md)**
Passenger/CloudLinux dağıtımı: **[docs/DEPLOYMENT-PASSENGER.md](docs/DEPLOYMENT-PASSENGER.md)**

```bash
npm run test:security     # Bölüm 30 güvenlik testleri (31 senaryo, canlı sunucuya karşı)
npm run backup            # pg_dump + storage + manifest → backups/<UTC>/
npm run restore -- backups/20261207T131004Z --yes
npm run build:standalone  # .next/standalone/server.js (Passenger startup dosyası)
```

Yeni uçlar:

| Uç | İşlev |
| --- | --- |
| `GET /api/manufacturer/capacity` | Fabrika/hat kapasitesi, doluluk, sipariş yükü, uyarılar, değişiklik geçmişi |
| `POST /api/manufacturer/capacity` | `update_capacity` — kapasite revizyonu + `production_capacity_history` + audit |
| `GET /api/manufacturer/reports/performans` | Ağırlıklı performans skor kartı CSV (veri yoksa puan üretmez) |

Güvenlik: `/api/*` üzerindeki yazma istekleri same-origin doğrulamasından geçer
(`Origin` ↔ `Host`, `Sec-Fetch-Site`); imzalı EXIMERA CORE çağrıları HMAC başlığıyla muaftır.

## Responsive tasarım (masaüstü / tablet / mobil)

| Görünüm | Genişlik | Düzen |
| --- | --- | --- |
| Masaüstü | ≥ 768 px | Sabit 258 px lacivert sidebar, 12 kolonlu içerik ızgarası, 4'lü KPI şeritleri |
| **Tablet** | **768–1279 px** | **Masaüstü ile birebir aynı** (sidebar sabit, çekmece yok, aynı ızgara ve tipografi) |
| Mobil | < 768 px | Hamburger + çekmece menü, tek/iki kolon kartlar |

Tailwind kırılımı bu nedenle `md` (48rem = 768 px) seviyesine çekildi: masaüstü kabuğu,
sidebar, panel ızgaraları ve giriş ekranındaki 7/5 hero-form bölünmesi tablette de aynı şekilde
görünür. 1280 px üzerindeki `xl:` ince ayarları (ör. 6'lı KPI şeridi) yalnızca çok geniş
ekranlarda devreye girer.
