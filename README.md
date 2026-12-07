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
