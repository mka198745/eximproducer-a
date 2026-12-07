"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { BTN_PRIMARY, BTN_SECONDARY, INPUT_CLS, LABEL_CLS } from "@/components/ui/PortalPrimitives";
import { authFetch, requestHandoffUrl, saveSessionToken } from "@/lib/client-auth";

const STEPS = [
  "1. Yetkili & Hesap",
  "2. Yasal Firma Bilgileri",
  "3. Sektör & İhracat",
  "4. Tesis & Kapasite",
];

const SECTORS = [
  "Demir ve Çelik",
  "Galvanizli Tel",
  "Plastik ve Polimer",
  "Kimyasallar",
  "Gübre",
  "Mermer & Yapı Malzemeleri",
  "Çimento ve Klinker",
  "Kahve, Kakao & Baharatlar",
  "Tıbbi ve Aromatik Bitkiler",
  "Bitkisel Yağlar",
  "Aktif Karbon / Kauçuk / EPDM",
  "Mobilya & Tekstil",
];

export default function UreticiKayitPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: "",
    title: "Genel Müdür",
    email: "",
    phone: "",
    password: "",
    legalName: "",
    tradeBrand: "",
    companyType: "Anonim Şirket",
    country: "Türkiye",
    city: "",
    address: "",
    website: "",
    foundedYear: "2010",
    tradeRegistryNo: "",
    taxNumber: "",
    mainSector: "Demir ve Çelik",
    subSectorsText: "",
    exportCountriesText: "Almanya, İtalya, Hollanda",
    exportExperienceYears: "5",
    employeeCount: "45",
    factoryName: "",
    monthlyCapacity: "500",
    capacityUnit: "Ton",
    annualRevenueBand: "5M - 10M USD",
    presentationSummary: "",
  });

  function set(k: keyof typeof form, v: string) {
    setForm((prev) => ({ ...prev, [k]: v }));
  }

  async function submitApplication(submitImmediately: boolean) {
    setError(null);
    setLoading(true);
    try {
      const res = await authFetch("/api/manufacturer/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          foundedYear: form.foundedYear ? Number(form.foundedYear) : undefined,
          exportExperienceYears: Number(form.exportExperienceYears || 0),
          employeeCount: Number(form.employeeCount || 1),
          monthlyCapacity: Number(form.monthlyCapacity || 0),
          subSectors: form.subSectorsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          exportCountries: form.exportCountriesText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          submitImmediately,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Başvuru oluşturulamadı.");
        return;
      }
      if (typeof data.token === "string") saveSessionToken(data.token);

      if (window.top !== window.self) {
        const handoffUrl = await requestHandoffUrl("/uretici/panel/firma");
        if (handoffUrl) {
          window.location.assign(handoffUrl);
          return;
        }
      }

      router.push("/uretici/panel/firma");
      router.refresh();
    } catch {
      setError("Sunucu hatası oluştu.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA]">
      <header className="border-b border-slate-200 bg-[#0B1F3A] px-6 py-4 text-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <Link href="/uretici/giris">
            <BrandMark variant="dark" />
          </Link>
          <Link
            href="/uretici/giris"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#BFC5CE] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Giriş Ekranına Dön
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Yeni Üretici Onboarding Başvurusu</h1>
          <p className="mt-1 text-sm text-[#526071]">
            EXIMERA kapalı devre tedarik ağına başvurun. Kayıt sonrası kendi izole portal alanınızda
            yasal belgelerinizi ve 25 kriterli fabrika denetim ön beyanınızı tamamlayabilirsiniz.
          </p>
        </div>

        {/* Stepper */}
        <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STEPS.map((label, idx) => {
            const done = idx < step;
            const active = idx === step;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setStep(idx)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "border-[#1F5EFF] bg-[#1F5EFF] text-white"
                    : done
                      ? "border-[#00A86B]/30 bg-[#E6F7F0] text-[#007A4D]"
                      : "border-slate-200 bg-white text-[#526071]"
                }`}
              >
                {done && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={LABEL_CLS}>Yetkili Adı Soyadı *</label>
                <input className={INPUT_CLS} value={form.fullName} onChange={(e) => set("fullName", e.target.value)} placeholder="Örn. Mehmet Kaya" />
              </div>
              <div>
                <label className={LABEL_CLS}>Unvan / Pozisyon</label>
                <input className={INPUT_CLS} value={form.title} onChange={(e) => set("title", e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>Kurumsal E-Posta *</label>
                <input type="email" className={INPUT_CLS} value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="yetkili@firma.com.tr" />
              </div>
              <div>
                <label className={LABEL_CLS}>Telefon *</label>
                <input className={INPUT_CLS} value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+90 532 000 00 00" />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Portal Parolası (En az 8 karakter) *</label>
                <input type="password" className={INPUT_CLS} value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="Güçlü bir parola belirleyin" />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Resmi Firma Unvanı *</label>
                <input className={INPUT_CLS} value={form.legalName} onChange={(e) => set("legalName", e.target.value)} placeholder="Örn. Marmara Metal ve Profil San. Tic. A.Ş." />
              </div>
              <div>
                <label className={LABEL_CLS}>Ticari Marka *</label>
                <input className={INPUT_CLS} value={form.tradeBrand} onChange={(e) => set("tradeBrand", e.target.value)} placeholder="Örn. MARMARA METAL" />
              </div>
              <div>
                <label className={LABEL_CLS}>Firma Türü</label>
                <select className={INPUT_CLS} value={form.companyType} onChange={(e) => set("companyType", e.target.value)}>
                  <option>Anonim Şirket</option>
                  <option>Limited Şirket</option>
                  <option>Kooperatif</option>
                  <option>Diğer Kurumsal Üretici</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Ülke *</label>
                <input className={INPUT_CLS} value={form.country} onChange={(e) => set("country", e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>Şehir *</label>
                <input className={INPUT_CLS} value={form.city} onChange={(e) => set("city", e.target.value)} placeholder="Bursa" />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Açık Merkez Adresi *</label>
                <input className={INPUT_CLS} value={form.address} onChange={(e) => set("address", e.target.value)} placeholder="OSB Mah. 4. Cadde No:12" />
              </div>
              <div>
                <label className={LABEL_CLS}>Ticaret Sicil Numarası *</label>
                <input className={INPUT_CLS} value={form.tradeRegistryNo} onChange={(e) => set("tradeRegistryNo", e.target.value)} placeholder="BRS-55102" />
              </div>
              <div>
                <label className={LABEL_CLS}>Vergi Numarası *</label>
                <input className={INPUT_CLS} value={form.taxNumber} onChange={(e) => set("taxNumber", e.target.value)} placeholder="6120445890" />
              </div>
              <div>
                <label className={LABEL_CLS}>Kuruluş Yılı</label>
                <input type="number" className={INPUT_CLS} value={form.foundedYear} onChange={(e) => set("foundedYear", e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>Web Sitesi</label>
                <input className={INPUT_CLS} value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={LABEL_CLS}>Ana Üretim Sektörü *</label>
                <select className={INPUT_CLS} value={form.mainSector} onChange={(e) => set("mainSector", e.target.value)}>
                  {SECTORS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Alt Sektörler (virgülle ayırın)</label>
                <input className={INPUT_CLS} value={form.subSectorsText} onChange={(e) => set("subSectorsText", e.target.value)} placeholder="Kutu profil, sıcak daldırma" />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>İhracat Yaptığı Ülkeler (virgülle ayırın)</label>
                <input className={INPUT_CLS} value={form.exportCountriesText} onChange={(e) => set("exportCountriesText", e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>İhracat Deneyimi (Yıl)</label>
                <input type="number" className={INPUT_CLS} value={form.exportExperienceYears} onChange={(e) => set("exportExperienceYears", e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>Toplam Çalışan Sayısı</label>
                <input type="number" className={INPUT_CLS} value={form.employeeCount} onChange={(e) => set("employeeCount", e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Yıllık Ciro Aralığı (Opsiyonel · Erişimi Kısıtlı)</label>
                <select className={INPUT_CLS} value={form.annualRevenueBand} onChange={(e) => set("annualRevenueBand", e.target.value)}>
                  <option value="">Belirtmek istemiyorum</option>
                  <option>1M USD altı</option>
                  <option>1M - 5M USD</option>
                  <option>5M - 10M USD</option>
                  <option>10M - 25M USD</option>
                  <option>25M - 50M USD</option>
                  <option>50M USD üzeri</option>
                </select>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Ana Üretim Tesisi Adı</label>
                <input className={INPUT_CLS} value={form.factoryName} onChange={(e) => set("factoryName", e.target.value)} placeholder="Örn. Bursa OSB Ana Fabrika" />
              </div>
              <div>
                <label className={LABEL_CLS}>Aylık Kurulu Kapasite</label>
                <input type="number" className={INPUT_CLS} value={form.monthlyCapacity} onChange={(e) => set("monthlyCapacity", e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>Kapasite Birimi</label>
                <select className={INPUT_CLS} value={form.capacityUnit} onChange={(e) => set("capacityUnit", e.target.value)}>
                  <option>Ton</option>
                  <option>Adet</option>
                  <option>m²</option>
                  <option>m³</option>
                  <option>Kg</option>
                  <option>Litre</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Firma Sunumu & Üretim Özeti</label>
                <textarea rows={3} className={INPUT_CLS} value={form.presentationSummary} onChange={(e) => set("presentationSummary", e.target.value)} placeholder="Tesis altyapınız, sertifikalarınız ve temel ihracat ürünleriniz hakkında kısa bilgi..." />
              </div>
              <div className="sm:col-span-2 rounded-xl border border-[#00A86B]/25 bg-[#E6F7F0]/60 p-4 text-xs text-[#0B1F3A] flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-[#00A86B] shrink-0 mt-0.5" />
                <div>
                  <strong>EXIMERA Doğrulama Politikası:</strong> Başvurunuz oluşturulduğunda size özel
                  izole çalışma alanınız açılır. Nihai üretici onayı, yasal belgeler ve 25 kriterli
                  fabrika denetimi sonrası <strong>EXIMERA yöneticisi</strong> tarafından verilir.
                </div>
              </div>
            </div>
          )}

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className={BTN_SECONDARY}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Önceki Adım
            </button>

            <div className="flex items-center gap-2">
              {step < STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                  className={BTN_PRIMARY}
                >
                  Sonraki Adım
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => submitApplication(false)}
                    className={BTN_SECONDARY}
                  >
                    Taslak Olarak Kaydet
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => submitApplication(true)}
                    className={BTN_PRIMARY}
                  >
                    {loading ? "Başvuru Gönderiliyor..." : "Başvuruyu Tamamla & Giriş Yap"}
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
