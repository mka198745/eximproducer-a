# EXIMERA Manufacturer Portal — FAZ DURUM RAPORU

**Rapor tarihi:** 2026-12-07
**Kod tabanı:** `arena/a92c72ba-eximproducer-a` (Next.js 16.4.6 · React 19 · Drizzle ORM · PostgreSQL 16)
**Referans:** MASTER DEVELOPMENT PROMPT V1.0 (Bölüm 33 — Geliştirme Fazları)

---

## 1. Yönetici Özeti

| Faz | Kapsam | Durum | Tamamlanma |
| --- | --- | --- | --- |
| FAZ 0 | Mevcut proje analizi | ✅ Bu raporla tamamlandı | 100% |
| FAZ 1 | Portal altyapısı (auth, RBAC, DB, storage, audit, API) | ✅ Çalışıyor, ufak boşluklar | ~90% |
| FAZ 2 | Firma & onboarding (profil, KYC, belge, sertifika, fabrika, 25 kriter denetim) | ✅ Ana akış var | ~80% |
| FAZ 3 | Ürün & kapasite | ✅ Var, normalize tablolar eksik | ~75% |
| FAZ 4 | RFQ & teklif | ✅ Var, EXIMERA Core entegrasyonu simülasyon seviyesinde | ~80% |
| FAZ 5 | Sipariş & üretim (numune, WIP, gecikme) | ✅ Var | ~80% |
| FAZ 6 | Kalite & paketleme (NCR/CAPA, QR etiket, yükleme) | ✅ Var, PDF etiket yok | ~80% |
| FAZ 7 | Finans & iletişim | ✅ Var | ~85% |
| FAZ 8 | AI / Decision Intelligence | ✅ 8 ajan, 8 kural, onay akışı | ~80% |
| FAZ 9 | İleri analitik | ⚠️ Kısmi (what-if simülatörü var, ayrı analitik katmanı yok) | ~25% |
| FAZ 10 | Production (güvenlik/performans testi, backup, Passenger, MySQL) | ❌ Bu turda başlatıldı | ~35% |

**Genel:** Fonksiyonel kapsam yüksek (portal uçtan uca kullanılabilir), kurumsal üretim
hazırlığı (test, yedekleme, deployment, veri göçü) düşük. Bu turda FAZ 10 ağırlıklı
çalışıldı; FAZ 9 için yol haritası çıkarıldı.

---

## 2. Ölçülebilir Envanter

| Kalem | Master prompt beklentisi | Mevcut |
| --- | --- | --- |
| Veritabanı tablosu | ~130 (Bölüm 26) | **60** + 1 yeni (`manufacturer_auth_nonces`) |
| API uç grubu | 19 modül (Bölüm 29) | **17** modül / 30 route dosyası |
| Panel sayfası | 24 (Bölüm 25.2 sidebar) | **23** sayfa + giriş/kayıt |
| RBAC izni | Modül bazlı | **48 izin**, 9 rol (Bölüm 5 ile uyumlu) |
| AI ajanı | 8 (Bölüm 23.2) | **8** |
| AI kuralı | Yönetilebilir | **8** aktif kural (`ai_rules`) |
| Rapor tipi | 15 (Bölüm 31) | **14** (+ bu turda `performans`) |
| Audit log | Zorunlu | ✅ `audit_logs`, `security_events` yok |
| Depolama | Özel klasör + metadata | ✅ `stored_files` + `storage/manufacturer/...` |
| Otomatik test | Bölüm 30/33 | **0 → 31 güvenlik testi (FAZ 1–2 altyapısı dahil)** |

---

## 3. Faz Detayları

### FAZ 1 — Portal altyapısı (≈90%)

**Yapılanlar**
- Bağımsız portal: yalnız `/uretici/*` ve `/api/manufacturer/*`; diğer portal tabloları yok.
- Auth: scrypt + `timingSafeEqual`, DB'de `sha256(token)`, 7 gün TTL, brute-force kilidi,
  çerez politikası (`SameSite=None; Secure; Partitioned` / localhost `Lax`), Bearer &
  `X-Auth-Token` zinciri, 120 sn handoff nonce'u, `change-password`, `diag`.
- RBAC: 48 izin, 9 rol, `requireAuth(req, permission)` her API'de backend kontrolü,
  `customPermissions` ile rol özelleştirme.
- Tenant izolasyonu: tüm sorgular `auth.organizationId` ile; başka org id'si istenirse
  `IDOR_BLOCKED` audit kaydı + 403.
- Audit log: login/logout/RBAC/IDOR/CRUD olayları.
- Dosya: private storage, MIME + 10 MB limiti, path traversal koruması, token'lı indirme.
- API güvenliği: HMAC-SHA256 + timestamp (±5 dk) + nonce + idempotency key.

**Eksikler**
- `security_events`, `system_settings`, `invitations` tablosu var ama **davet akışı yok**.
- CSRF koruması yoktu → **bu turda same-origin guard eklendi**.
- Rate limit in-memory (çok instance'ta paylaşılmaz).
- Parola politikası güçlü değil (min 6 karakter; `change-password` 10 istiyor).

### FAZ 2 — Firma & onboarding (≈80%)

**Yapılanlar**
- 10 adımlı başvuru sihirbazı (`/uretici/kayit`), `onboarding_applications` + `onboarding_steps`,
  10 durumlu yaşam döngüsü (`taslak → onaylandi`), `manufacturer_status_history`.
- Firma profili, yetkili kişiler, kullanıcı yönetimi (rol atama), yıllık ciro alanı
  `profile:revenue` izniyle maskeleniyor.
- Belge kasası: kategori, versiyon (`document_versions`), son kullanma takibi,
  60/30 gün uyarıları, yenileme talebi; sertifika durum rozetleri.
- Fabrikalar + hatlar + kapasite geçmişi (`production_capacity_history`).
- 25 kriterli denetim: ön beyan + denetçi puanı (0–5), `/125 → 100` skorlama,
  uygunsuzluk/CAPA.

**Eksikler**
- `manufacturer_addresses`, `factory_machinery`, `factory_working_calendars` tabloları yok.
- `certificates`, `certificate_expiry_events`, `document_verifications`, `document_categories`
  ayrı tablo değil (belge kaydının alanları).
- `factory_audit_templates`, `factory_audit_evidence`, `audit_findings` yok
  (kanıt/uygunsuzluk denetim yanıtı alanlarında).
- Davet (invitations) akışı yok; kullanıcılar yalnızca mevcut kullanıcı tarafından oluşturuluyor.

### FAZ 3 — Ürün & kapasite (≈75%)

**Yapılanlar**
- Ürün kartı: kod, kategori, teknik özellikler (jsonb), HS/GTİP, menşe, marka, ambalaj,
  birim, MOQ, aylık/yıllık kapasite, üretim ve numune süresi, TDS/COA/SDS bayrakları.
- Versiyonlama (`product_versions`) — devam eden siparişlerde kilitli spesifikasyon.
- Fabrika ve hat bazlı kapasite, kullanım oranı, geçmiş, kapasite aşım uyarısı,
  What-If yeni sipariş simülatörü.

**Eksikler**
- `/api/manufacturer/capacity` ucu yoktu (kapasite sayfası `factories` ucunu kullanıyor)
  → **bu turda eklendi**.
- `product_specifications`, `product_hs_codes`, `product_certifications`, `product_images`,
  `product_documents`, `product_packaging`, `production_allocations`, `production_calendars`
  normalize tabloları yok (jsonb/alan olarak tutuluyor).
- Ürün fotoğrafı yükleme akışı sınırlı (dosya kasası üzerinden).

### FAZ 4 — RFQ & teklif (≈80%)

**Yapılanlar**
- Yalnız atanmış RFQ'lar; alıcı kimliği yok. Teknik şartname, miktar, Incoterms, liman,
  sertifika/kalite gereksinimleri, teklif son tarihi.
- Teklif: EXW/FCA/FOB, birim fiyat, para birimi, MOQ, üretim süresi, numune/ambalaj maliyeti,
  ödeme koşulları, geçerlilik, istisnalar; versiyonlama (`quote_versions`), revizyon akışı.
- 8 durumlu teklif yaşam döngüsü; süre dolumu kuralı (`QUOTE_DEADLINE_SOON`).

**Eksikler**
- `rfq_items`, `rfq_requirements`, `rfq_attachments`, `supplier_quote_items`,
  `quote_attachments` ayrı tablo değil.
- Gerçek EXIMERA Core bağlantısı yok; imzalı giriş ucu + `simulate_core_sync` var.
  Retry/kuyruk ve reconciliation işi yok.

### FAZ 5 — Sipariş & üretim (≈80%)

**Yapılanlar**
- `EXM-PO-YYYY-XXXXXX` siparişler, teknik şartname kilidi, kabul/revizyon/termin teyidi,
  durum tarihçesi, sipariş belgeleri.
- Numune: plan, foto, kargo/ takip no, gönderim tarihi, onay/revizyon durumu;
  **teknik onay gelmeden seri üretim kilidi** (istisna: yetkili onayı).
- Üretim: 12 aşama, WIP yüzdesi, miktar/kalan, foto/video notu, günlük-haftalık-aylık
  takvim görünümü, gecikme kaydı (neden + yeni termin + alternatif plan + EXIMERA bildirimi).

**Eksikler**
- `sample_versions`, `sample_shipments`, `sample_approvals`, `production_orders`,
  `production_tasks`, `production_materials`, `production_allocations` yok.
- Gerçek dosya (foto/video) yükleme, üretim güncellemesinde alan olarak tutuluyor.

### FAZ 6 — Kalite & paketleme (≈80%)

**Yapılanlar**
- Hammadde/iç/nihai/paketleme kontrol kayıtları, parti-lot, kabul/ret miktarı, test sonucu.
- NCR + kök neden + düzeltici/önleyici faaliyet + termin + kapanış onayı (`quality:close_ncr`).
- Paketleme planı: koli/palet, net-brüt ağırlık, CBM, lot, üretim/son kullanma tarihi.
- QR kodlu EXIMERA koli etiketi (`qrcode` → data URL), koli/palet numarası, PO referansı.
- Yükleme hazırlığı: hazır tarihi, koli/palet, ağırlık, konteyner no, mühür no, checklist.

**Eksikler**
- Etiket **PDF** çıktısı yok (PNG/data-URL var), barkod (Code128) yok.
- `packaging_items`, `carton_records`, `pallet_records`, `loading_photos`, `barcode_labels`,
  `quality_checklists/results/findings/evidence` tabloları yok.

### FAZ 7 — Finans & iletişim (≈85%)

**Yapılanlar**
- Fatura, hakediş kilometre taşları (`payment_milestones`), ödeme talebi, ödenen/bekleyen,
  vade, ödeme referansı; `finance:read/write` ile izole.
- Mesajlaşma (konuşma + mesaj), görevler, bildirimler, duyurular, destek/şikâyet yok.
- AI finans asistanı RBAC kapısıyla.

**Eksikler**
- `invoice_items`, `payment_terms`, `payment_records`, `supplier_financial_ledger` yok.
- `support_tickets`, `task_assignments` yok.

### FAZ 8 — AI / Decision Intelligence (≈80%)

**Yapılanlar**
- Türkçe intent tanıma, entity çıkarımı, güven skoru, bağlam, bilgi tabanı (`ai_knowledge_documents`).
- 8 ajan: genel, üretim planlama, RFQ/teklif, kalite, belge, paketleme, finans, performans.
- 8 kural + çalıştırma geçmişi (`ai_rule_executions`), uyarılar (`ai_alerts`), açıklanabilirlik
  (kullanılan veri, kural, hesaplama, güven, öneri).
- Hassas aksiyonlar `ai_action_approvals` ile insan onayına düşüyor; `ai:approve` kapısı.
- Alıcı/rakip/marj sorguları `security_boundary` ile reddediliyor.

**Eksikler**
- `ai_intents`, `ai_entities`, `ai_agent_tools`, `ai_agent_permissions`, `ai_knowledge_chunks`,
  `ai_rule_versions`, `ai_decisions`, `ai_decision_evidence`, `ai_workflows`,
  `ai_workflow_steps` tabloları yok (mantık kod içinde sabit).
- Kural motoru istek üzerine çalışıyor; **zamanlanmış (cron) çalıştırma yok**.
- Vektör/embedding tabanlı bilgi araması yok (anahtar kelime + jsonb).

### FAZ 9 — İleri analitik (≈25%)

**Var:** What-If kapasite simülatörü, gecikme risk göstergeleri, kalite trend özetleri,
ağırlıklı performans skor kartı (veri yoksa uydurma puan üretmiyor).

**Yok:** üretim tahmini (forecast), kapasite optimizasyonu, termin risk skorlama modeli,
maliyet anomali tespiti, çok dönemli trend analizi, ayrı analitik API'si.
→ Sprint C'de `analytics` ucu + panel sekmesi öneriliyor.

### FAZ 10 — Production (≈35% → bu turda yükseltildi)

| Kalem | Durum |
| --- | --- |
| Güvenlik testleri (Bölüm 30, 10 senaryo) | ✅ `npm run test:security` (31 test) |
| CSRF koruması | ✅ same-origin guard |
| Backup / restore | ✅ `scripts/backup.sh` / `restore.sh` + retention |
| Standalone build | ✅ `NEXT_OUTPUT_STANDALONE=true` (bu turda doğrulandı) |
| Passenger / CloudLinux 8 | ✅ `docs/DEPLOYMENT-PASSENGER.md` |
| Performans testi | ⚠️ Basit smoke + gecikme ölçümü var, yük testi yok |
| SQLite | ❌ Aktif DB PostgreSQL (platform şablonu) |
| MySQL geçişi | ⚠️ Yalnız blueprint (`manufacturer-db/adapter.ts`) + portable JSON export |

---

## 4. Mimari Sapmalar (önem sırasıyla)

1. **SQLite → PostgreSQL.** Prompt Bölüm 4/26/27 `data/eximera-manufacturer.db` + `better-sqlite3`
   istiyor; proje platformun PostgreSQL şablonu üzerine kurulmuş. Drizzle sorguları taşınabilir
   tutulmuş ve `adapter.ts` SQLite/MySQL hedef pragmalarını belgeliyor, ancak gerçek SQLite
   çalışma zamanı yok. **Karar gerekiyor:** (a) PostgreSQL'de kal (önerilen: yönetilen yedek +
   eşzamanlı erişim), (b) SQLite'a geç (tek dosya, WAL, hosting bağımsızlığı).
2. **Tablo normalizasyonu.** 60 tablo, prompttaki ~130 tablonun işlevsel çekirdeğini kapsıyor;
   alt kalemler (items, attachments, evidence, versions) çoğunlukla jsonb/kolon olarak tutuluyor.
   MySQL göçü öncesi bu alanların ayrıştırılması önerilir.
3. **EXIMERA Core entegrasyonu.** İmzalı giriş + idempotency + simülasyon mevcut; gerçek
   karşı sistem yok. Retry/kuyruk/reconciliation planlanmalı.
4. **Kimlik doğrulama.** İlk sürümde çerez `SameSite=Lax` idi ve iframe önizlemede oturum
   düşüyordu; önceki turda token zinciri + partitioned çerez + handoff ile çözüldü.

---

## 5. Bölüm 30 Güvenlik Testleri — Durum

| # | Senaryo | Durum |
| --- | --- | --- |
| 1 | A, B'nin ürünlerini göremez | ✅ otomatik test |
| 2 | A, B'nin siparişlerini göremez | ✅ otomatik test |
| 3 | A, B'nin belgesini indiremez | ✅ otomatik test |
| 4 | A, B'nin finansını göremez | ✅ otomatik test |
| 5 | Üretim müdürü finans ekranına erişemez | ✅ otomatik test |
| 6 | Finans kullanıcısı üretim planını değiştiremez | ✅ otomatik test |
| 7 | İstemciden gelen yabancı `organizationId` reddedilir | ✅ otomatik test |
| 8 | Alıcı kimliği / satış fiyatı / marj hiçbir API'de yok | ✅ otomatik test |
| 9 | AI başka üreticinin verisini vermez | ✅ otomatik test |
| 10 | Başka portal veritabanına erişim yok | ✅ otomatik test |

---

## 6. Yol Haritası

**Sprint A (bu tur — tamamlandı, doğrulandı):**
- CSRF/same-origin koruması, `/api/manufacturer/capacity` ucu, `performans` raporu,
  yedekleme/geri yükleme, 31 senaryolu güvenlik test paketi, Passenger/standalone dokümanı.

**Sprint B (önerilen, 1 tur):**
- Eksik normalize tablolar: `product_images`, `product_certifications`, `certificate_expiry_events`,
  `factory_audit_evidence`, `packaging_items`, `carton_records`, `pallet_records`,
  `invoice_items`, `payment_records`.
- Etiket PDF + Code128 barkod; `loading_photos` gerçek dosya yükleme.
- Davet (invitations) akışı ve `security_events`.
- Zamanlanmış kural motoru (cron endpoint + `synchronization_jobs`).

**Sprint C (önerilen):**
- FAZ 9 analitik katmanı: `/api/manufacturer/analytics` (forecast, risk skoru, trend, anomali),
  dashboard analitik sekmesi.
- EXIMERA Core gerçek entegrasyon: kuyruk, retry, reconciliation, `idempotency_records`.
- MySQL/SQLite göç paketi: şema dönüştürücü + doğrulama betiği.

**Karar gereken konular:**
1. SQLite mı PostgreSQL mi? (Bölüm 4 vs mevcut şablon)
2. Gerçek EXIMERA Core API sözleşmesi (endpoint, kimlik, alan haritası).
3. Resmî 25 kriter denetim standardı dokümanı.
4. Hosting: Passenger mı, yönetilen Node runtime mı?

---

## FAZ 1 Altyapı — Tamamlanan Güvenlik Katmanı (2026-12-07)

| Bileşen | Dosya | Not |
|---|---|---|
| Ayar katmanı | `src/lib/settings.ts` | 7 güvenlik anahtarı, global → organizasyon override, aralık doğrulaması |
| Parola politikası | `src/lib/security/policy.ts` | min uzunluk, karmaşıklık, yaygın/ardışık parola + e-posta/isim eşleşmesi |
| Güvenlik olayları | `src/lib/security/events.ts`, `security_events` tablosu | 19 olay tipi, önem sırası, hassas alan maskeleme |
| Oturum sertleştirme | `src/lib/auth/session.ts` | ayarlanabilir TTL (1–30 gün), token rotasyonu, cihaz/IP kaydı |
| Giriş koruması | `auth/login` | IP + e-posta rate limit, sabit zamanlı doğrulama, 8 hatalı girişte kilit (423), şeffaf yeniden hash |
| Parola değiştirme | `auth/change-password` | mevcut parola doğrulama, politika, diğer oturumların iptali |
| Davet akışı | `organization/invitations`, `auth/accept-invite`, `/uretici/davet` | tek kullanımlık token (SHA-256), 72 saat TTL, org/rol önizlemesi |
| Oturum yönetimi | `auth/sessions` | cihaz listesi, tek/diğer/tüm oturum iptali |
| Ayar API | `settings` | `integration:read` / `integration:write` RBAC, audit + güvenlik olayı |
| Olay API | `security/events` | org izolasyonlu akış + 24 saat/30 gün özeti |
| İmzalı API | `integration` | HMAC ±5 dk, nonce defteri (`integration_nonces`) ile tekrar saldırısı engeli (409 `NONCE_REPLAY`) |
| RBAC | `organization/users` | custom izin kodları beyaz listeye karşı doğrulanır, güvenlik olayı yazılır |
| Arayüz | `panel/ayarlar?tab=guvenlik` | politika formu, aktif oturumlar, güvenlik olay tablosu, davet oluşturma |

**Testler:** `npm run test:security` → **26/26 geçti** (kilitlenme, davet tek kullanımlığı, zayıf parola reddi, ayar aralığı, oturum iptali, custom izin doğrulaması dahil).

---

## FAZ 2 Altyapı — Firma / Onboarding / Belge / Sertifika / Fabrika / 25 Kriter Denetim (2026-12-07)

| Bileşen | Dosya | Not |
|---|---|---|
| Onboarding | `api/manufacturer/onboarding` | 10 kanonik adım; adımlar **veriden otomatik doğrulanır** (profil, yetkili kişi, yasal belge, fabrika, ürün, sertifika, kapasite, 25 kriter ön beyanı); eksik varsa `422 ONBOARDING_INCOMPLETE` + blocker listesi; onaylı başvuru yeniden gönderilemez |
| Yetkili kişiler | `api/manufacturer/profile/contacts` | Ekle/düzenle/sil, tek "ana iletişim" kuralı, org izolasyonu (cross-org 404), audit log |
| Sertifika uyum | `api/manufacturer/certificates` | Geçerlilik kovaları (≤30/≤60/≤90), asgari kapsam kontrolü (ISO + sektörel), yenileme kuyruğu ve talebi |
| Denetim gönderimi | `api/manufacturer/audits/submit` | 25 kriterde ≥15 karakter açıklama + pozitif puan için kanıt referansı; aksi halde `422 AUDIT_INCOMPLETE` |
| Denetçi skoru | `api/manufacturer/audits/review` | 0–5 denetçi puanı, NCR/CAPA, tüm kriterler puanlanmadan kapatma engeli, açık CAPA varsa `capa_bekliyor` |
| Denetim kilidi | `api/manufacturer/audits` (PATCH) | İncelemeye gönderilmiş denetimde ön beyan satırları salt okunur (`409 AUDIT_LOCKED`) |
| Arayüz | `panel/firma` | Yetkili kişi yönetimi, otomatik doğrulanan onboarding adımları, eksik adım uyarıları, "İncelemeye Gönder" / "Geri Çek" |
| Arayüz | `panel/denetim` | Tamamlanma çubuğu, bölüm bazlı ortalamalar, kanıt eksiği göstergesi, gönderim kilidi ve "İncelemeye Gönder" |
| Arayüz | `panel/belgeler` | "Sertifika Uyum Kontrolü" kartı: eksik zorunlu kategoriler + yenileme kuyruğundan tek tıkla talep |
| Şema | `factory_audits` | `submitted_at`, `reviewed_at`, `reviewed_by` kolonları eklendi |

**Uçtan uca doğrulama:** yeni denetim → 25 kriter doldurma → gönderim (ön beyan 80/100) → denetçi puanlaması (60/100) → `tamamlandi` akışı canlı sunucuda test edildi.
**Testler:** `npm run test:security` → **31/31** (onboarding kapısı, yetkili kişi IDOR, eksik ön beyan, denetim kilidi, sertifika kapsamı dahil).
