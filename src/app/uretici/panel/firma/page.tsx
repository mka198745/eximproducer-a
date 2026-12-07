"use client";

import React, { useEffect, useState } from "react";
import { Award, CheckCircle2, Clock, Save, ShieldCheck, User } from "lucide-react";
import {
  BTN_PRIMARY,
  Card,
  INPUT_CLS,
  LABEL_CLS,
  LoadingPanel,
  PageHeader,
  StatusBadge,
  ToastBanner,
} from "@/components/ui/PortalPrimitives";
import { authFetch } from "@/lib/client-auth";

interface ProfilePayload {
  organization: { id: string; code: string; status: string };
  profile: {
    legalName: string;
    tradeBrand: string;
    companyType: string;
    country: string;
    city: string;
    address: string;
    website: string;
    foundedYear: number | null;
    tradeRegistryNo: string;
    taxNumber: string;
    taxOffice: string;
    mainSector: string;
    subSectors: string[];
    exportCountries: string[];
    exportExperienceYears: number;
    employeeCount: number;
    factoryCount: number;
    capacitySummary: string;
    annualRevenueBand: string;
    email: string;
    phone: string;
    presentationSummary: string;
  };
  contacts: { id: string; fullName: string; title: string; department: string; email: string; phone: string; isPrimary: boolean; isAuthorizedSigner: boolean }[];
  statusHistory: { id: string; previousStatus: string | null; newStatus: string; reason: string; changedBy: string; createdAt: string }[];
  onboarding: { applicationNo: string; status: string; completionPct: number; reviewerNote: string } | null;
  onboardingSteps: { id: string; stepOrder: number; titleTr: string; status: string; note: string }[];
  scorecard: { id: string; code: string; nameTr: string; weight: number; score: number | null; sampleSize: number; note: string; period: string }[];
  canViewRevenue: boolean;
}

export default function FirmaProfilPage() {
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [tab, setTab] = useState<"profil" | "onboarding" | "performans">("profil");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});

  async function load() {
    const res = await authFetch("/api/manufacturer/profile");
    if (res.ok) {
      const json: ProfilePayload = await res.json();
      setData(json);
      if (json.profile) {
        setForm({
          legalName: json.profile.legalName || "",
          tradeBrand: json.profile.tradeBrand || "",
          companyType: json.profile.companyType || "",
          country: json.profile.country || "",
          city: json.profile.city || "",
          address: json.profile.address || "",
          website: json.profile.website || "",
          foundedYear: json.profile.foundedYear ? String(json.profile.foundedYear) : "",
          tradeRegistryNo: json.profile.tradeRegistryNo || "",
          taxNumber: json.profile.taxNumber || "",
          taxOffice: json.profile.taxOffice || "",
          mainSector: json.profile.mainSector || "",
          subSectors: (json.profile.subSectors || []).join(", "),
          exportCountries: (json.profile.exportCountries || []).join(", "),
          exportExperienceYears: String(json.profile.exportExperienceYears ?? 0),
          employeeCount: String(json.profile.employeeCount ?? 0),
          capacitySummary: json.profile.capacitySummary || "",
          annualRevenueBand: json.profile.annualRevenueBand || "",
          email: json.profile.email || "",
          phone: json.profile.phone || "",
          presentationSummary: json.profile.presentationSummary || "",
        });
      }
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setToast(null);
    const res = await authFetch("/api/manufacturer/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        legalName: form.legalName,
        tradeBrand: form.tradeBrand,
        companyType: form.companyType,
        country: form.country,
        city: form.city,
        address: form.address,
        website: form.website,
        foundedYear: form.foundedYear ? Number(form.foundedYear) : null,
        tradeRegistryNo: form.tradeRegistryNo,
        taxNumber: form.taxNumber,
        taxOffice: form.taxOffice,
        mainSector: form.mainSector,
        subSectors: form.subSectors.split(",").map((s) => s.trim()).filter(Boolean),
        exportCountries: form.exportCountries.split(",").map((s) => s.trim()).filter(Boolean),
        exportExperienceYears: Number(form.exportExperienceYears || 0),
        employeeCount: Number(form.employeeCount || 0),
        capacitySummary: form.capacitySummary,
        ...(data?.canViewRevenue ? { annualRevenueBand: form.annualRevenueBand } : {}),
        email: form.email,
        phone: form.phone,
        presentationSummary: form.presentationSummary,
      }),
    });
    const out = await res.json();
    setSaving(false);
    if (res.ok) {
      setToast({ type: "success", text: "Firma profili başarıyla güncellendi ve denetim loguna işlendi." });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Güncelleme yetkiniz yok veya hata oluştu." });
    }
  }

  if (!data) return <LoadingPanel />;

  const activeWeight = data.scorecard.reduce((s, c) => (c.score !== null && c.sampleSize > 0 ? s + c.weight : s), 0);
  const weightedSum = data.scorecard.reduce((s, c) => (c.score !== null && c.sampleSize > 0 ? s + (c.score / 100) * c.weight : s), 0);
  const overall = activeWeight > 0 ? Math.round((weightedSum / activeWeight) * 1000) / 10 : null;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Firma Profilim & Doğrulama"
        subtitle={`Organizasyon Kodu: ${data.organization.code} · Kurumsal kimlik, onboarding süreci ve EXIMERA performans skor kartı`}
        badge={<StatusBadge status={data.organization.status} />}
      />

      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          ["profil", "Kurumsal Profil & Yetkililer"],
          ["onboarding", "Onboarding Doğrulama Süreci"],
          ["performans", "EXIMERA Performans Skor Kartı (12 Kriter)"],
        ].map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k as typeof tab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              tab === k
                ? "bg-[#0B1F3A] text-white"
                : "border border-slate-200 bg-white text-[#526071] hover:text-[#0B1F3A]"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {tab === "profil" && (
        <div className="grid gap-5 md:grid-cols-12">
          <Card className="md:col-span-8" title="Firma Kayıt Bilgileri">
            <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Resmi Firma Unvanı</label>
                <input className={INPUT_CLS} value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Ticari Marka</label>
                <input className={INPUT_CLS} value={form.tradeBrand} onChange={(e) => setForm({ ...form, tradeBrand: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Firma Türü</label>
                <input className={INPUT_CLS} value={form.companyType} onChange={(e) => setForm({ ...form, companyType: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Ticaret Sicil No</label>
                <input className={INPUT_CLS} value={form.tradeRegistryNo} onChange={(e) => setForm({ ...form, tradeRegistryNo: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Vergi No / Dairesi</label>
                <input className={INPUT_CLS} value={form.taxNumber} onChange={(e) => setForm({ ...form, taxNumber: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Ülke</label>
                <input className={INPUT_CLS} value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Şehir</label>
                <input className={INPUT_CLS} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Adres</label>
                <input className={INPUT_CLS} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Kurumsal E-Posta</label>
                <input className={INPUT_CLS} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Telefon</label>
                <input className={INPUT_CLS} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Web Sitesi</label>
                <input className={INPUT_CLS} value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Kuruluş Yılı</label>
                <input type="number" className={INPUT_CLS} value={form.foundedYear} onChange={(e) => setForm({ ...form, foundedYear: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Ana Üretim Sektörü</label>
                <input className={INPUT_CLS} value={form.mainSector} onChange={(e) => setForm({ ...form, mainSector: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Alt Sektörler (virgülle)</label>
                <input className={INPUT_CLS} value={form.subSectors} onChange={(e) => setForm({ ...form, subSectors: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>İhracat Yapılan Ülkeler</label>
                <input className={INPUT_CLS} value={form.exportCountries} onChange={(e) => setForm({ ...form, exportCountries: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>İhracat Deneyimi (Yıl)</label>
                <input type="number" className={INPUT_CLS} value={form.exportExperienceYears} onChange={(e) => setForm({ ...form, exportExperienceYears: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Çalışan Sayısı</label>
                <input type="number" className={INPUT_CLS} value={form.employeeCount} onChange={(e) => setForm({ ...form, employeeCount: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>
                  Yıllık Ciro Aralığı{" "}
                  <span className="text-[10px] text-[#526071]">(Erişimi Kısıtlı — Firma Sahibi / Finans)</span>
                </label>
                <input
                  className={INPUT_CLS}
                  disabled={!data.canViewRevenue}
                  value={form.annualRevenueBand}
                  onChange={(e) => setForm({ ...form, annualRevenueBand: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Üretim Kapasitesi Özeti</label>
                <input className={INPUT_CLS} value={form.capacitySummary} onChange={(e) => setForm({ ...form, capacitySummary: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Firma Sunumu</label>
                <textarea rows={3} className={INPUT_CLS} value={form.presentationSummary} onChange={(e) => setForm({ ...form, presentationSummary: e.target.value })} />
              </div>
              <div className="sm:col-span-2 flex justify-end pt-2">
                <button type="submit" disabled={saving} className={BTN_PRIMARY}>
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Kaydediliyor..." : "Değişiklikleri Kaydet"}
                </button>
              </div>
            </form>
          </Card>

          <div className="md:col-span-4 space-y-5">
            <Card title="Yetkili Kişiler">
              <div className="space-y-3">
                {data.contacts.map((c) => (
                  <div key={c.id} className="rounded-lg border border-slate-100 bg-[#F5F7FA] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-[#1F5EFF]" />
                        {c.fullName}
                      </span>
                      {c.isAuthorizedSigner && (
                        <span className="rounded bg-[#E6F7F0] px-1.5 py-0.5 text-[10px] font-semibold text-[#007A4D]">
                          İmza Yetkili
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[#526071]">{c.title} · {c.department}</div>
                    <div className="mt-1.5 font-mono text-[11px] text-[#172033]">{c.email}</div>
                    <div className="text-[11px] text-[#526071]">{c.phone}</div>
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Durum Tarihçesi">
              <div className="space-y-3">
                {data.statusHistory.map((h) => (
                  <div key={h.id} className="border-l-2 border-[#1F5EFF] pl-3 text-xs">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={h.newStatus} size="xs" />
                    </div>
                    <p className="mt-1 text-[#172033]">{h.reason}</p>
                    <p className="mt-0.5 text-[10px] text-[#526071]">{h.changedBy}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "onboarding" && (
        <div className="grid gap-5 md:grid-cols-12">
          <Card
            className="md:col-span-8"
            title={`10 Aşamalı Üretici Doğrulama Süreci (${data.onboarding?.applicationNo ?? "—"})`}
            subtitle="Nihai onay EXIMERA yöneticisi tarafından verilmektedir."
            headerRight={
              data.onboarding && (
                <span className="text-xs font-bold text-[#00A86B] tabular-nums">
                  %{data.onboarding.completionPct} Tamamlandı
                </span>
              )
            }
          >
            <div className="space-y-2.5">
              {data.onboardingSteps.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                        s.status === "onaylandi" || s.status === "tamamlandi"
                          ? "bg-[#00A86B] text-white"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {s.status === "onaylandi" ? <CheckCircle2 className="h-4 w-4" /> : s.stepOrder}
                    </span>
                    <div>
                      <div className="font-semibold text-[#0B1F3A]">{s.titleTr}</div>
                      {s.note && <div className="text-[11px] text-[#526071]">{s.note}</div>}
                    </div>
                  </div>
                  <StatusBadge status={s.status} size="xs" />
                </div>
              ))}
            </div>
          </Card>

          <Card className="md:col-span-4" title="EXIMERA Değerlendirme Notu">
            <div className="rounded-xl border border-[#1F5EFF]/20 bg-[#EBF2FF]/50 p-4 text-xs text-[#0B1F3A] space-y-2">
              <div className="flex items-center gap-2 font-bold">
                <ShieldCheck className="h-4 w-4 text-[#1F5EFF]" />
                Başvuru Durumu
              </div>
              <StatusBadge status={data.organization.status} />
              <p className="leading-relaxed text-[#526071] pt-1">
                {data.onboarding?.reviewerNote || "İnceleme süreci devam etmektedir."}
              </p>
            </div>
            <div className="mt-4 text-[11px] text-[#526071] flex items-start gap-2">
              <Clock className="h-4 w-4 shrink-0 text-slate-400 mt-0.5" />
              Desteklenen durumlar: Taslak, Başvuru Tamamlandı, Belge Eksik, İncelemede, Revizyon İstendi, Denetim Bekliyor, Onaylandı, Koşullu Onaylandı, Reddedildi, Askıya Alındı.
            </div>
          </Card>
        </div>
      )}

      {tab === "performans" && (
        <Card
          title="EXIMERA Üretici Performans Skor Kartı (Dönem: 2025-Q2)"
          subtitle="Yalnızca gerçek sipariş/kalite ölçümlerine dayanır. Yeterli veri olmayan kriterler için varsayımsal puan üretilmez."
          headerRight={
            <div className="flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2 text-white">
              <Award className="h-4 w-4 text-[#00A86B]" />
              <span className="text-xs text-[#BFC5CE]">Ağırlıklı Skor:</span>
              <span className="text-base font-extrabold tabular-nums">
                {overall !== null ? `${overall} / 100` : "Yetersiz Veri"}
              </span>
              <span className="text-[10px] text-[#BFC5CE]">(%{activeWeight} ağırlık)</span>
            </div>
          }
          noPad
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
                <tr>
                  <th className="px-5 py-3">Performans Kriteri</th>
                  <th className="px-4 py-3 text-center">Ağırlık</th>
                  <th className="px-4 py-3 text-center">Örneklem</th>
                  <th className="px-4 py-3">Puan (100)</th>
                  <th className="px-5 py-3">Açıklama</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.scorecard.map((c) => (
                  <tr key={c.code} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-semibold text-[#0B1F3A]">{c.nameTr}</td>
                    <td className="px-4 py-3 text-center font-mono tabular-nums">%{c.weight}</td>
                    <td className="px-4 py-3 text-center tabular-nums text-[#526071]">{c.sampleSize}</td>
                    <td className="px-4 py-3 w-52">
                      {c.score !== null && c.sampleSize > 0 ? (
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                c.score >= 90 ? "bg-[#00A86B]" : c.score >= 80 ? "bg-[#1F5EFF]" : "bg-amber-500"
                              }`}
                              style={{ width: `${c.score}%` }}
                            />
                          </div>
                          <span className="w-10 text-right font-bold tabular-nums text-[#0B1F3A]">{c.score}</span>
                        </div>
                      ) : (
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] italic text-slate-600">
                          Yeterli veri yok
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-[#526071]">{c.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
