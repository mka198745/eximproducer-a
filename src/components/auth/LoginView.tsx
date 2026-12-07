"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bot,
  Building2,
  Database,
  Lock,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { requestHandoffUrl, saveSessionToken } from "@/lib/client-auth";

const DEMO_ACCOUNTS = [
  {
    email: "sahip@anadolucelik.com.tr",
    label: "Firma Sahibi",
    org: "Anadolu Çelik A.Ş.",
    desc: "Tam yetki · Tüm modüller",
    tone: "blue",
  },
  {
    email: "uretim@anadolucelik.com.tr",
    label: "Üretim Müdürü",
    org: "Anadolu Çelik A.Ş.",
    desc: "Finans menüsü & API yasaklı",
    tone: "slate",
  },
  {
    email: "kalite@anadolucelik.com.tr",
    label: "Kalite Müdürü",
    org: "Anadolu Çelik A.Ş.",
    desc: "Denetim, QC, NCR & CAPA",
    tone: "slate",
  },
  {
    email: "finans@anadolucelik.com.tr",
    label: "Finans Müdürü",
    org: "Anadolu Çelik A.Ş.",
    desc: "Fatura & hakediş (üretim kilitli)",
    tone: "slate",
  },
  {
    email: "sahip@egepolimer.com.tr",
    label: "2. Firma (İzolasyon)",
    org: "Ege Polimer A.Ş.",
    desc: "Ayrı organizasyon veri testi",
    tone: "green",
  },
] as const;

export function LoginView() {
  const router = useRouter();
  const [email, setEmail] = useState("sahip@anadolucelik.com.tr");
  const [password, setPassword] = useState("Eximera2025!");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shows the reason a handoff/claim round-trip failed (?hata=oturum).
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("hata") === "oturum") {
      setError(
        "Oturum doğrulanamadı. Tarayıcınız üçüncü taraf çerezleri engelliyor olabilir; lütfen tekrar giriş yapın."
      );
    }
  }, []);

  async function doLogin(targetEmail: string, targetPassword: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/manufacturer/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
        credentials: "include",
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Giriş başarısız.");
        return;
      }

      // Header fallback (cookie-blocked iframes / Safari).
      if (typeof data.token === "string") saveSessionToken(data.token);

      // Cookie was set by the response; make sure it really lands by hopping
      // through a top-level claim navigation when the environment is iframed.
      if (window.top !== window.self) {
        const handoffUrl = await requestHandoffUrl("/uretici/panel/genel-bakis");
        if (handoffUrl) {
          window.location.assign(handoffUrl);
          return;
        }
      }

      router.push("/uretici/panel/genel-bakis");
      router.refresh();
    } catch {
      setError("Sunucu ile bağlantı kurulamadı.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F5F7FA]">
      {/* Left Executive Hero Panel */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between overflow-hidden bg-[#0B1F3A] p-10 xl:p-14 text-white">
        <img
          src="/images/hero-factory.png"
          alt="EXIMERA Modern Endüstriyel Üretim Tesisi"
          className="absolute inset-0 h-full w-full object-cover opacity-32"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#0B1F3A]/95 via-[#0B1F3A]/82 to-[#071529]/94" />

        <div className="relative z-10 flex items-center justify-between">
          <BrandMark variant="dark" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3 py-1 text-[11px] font-semibold text-[#BFC5CE]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#00A86B]" />
            Enterprise V1.0 · Bağımsız Portal
          </span>
        </div>

        <div className="relative z-10 max-w-2xl my-auto py-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#1F5EFF]/40 bg-[#1F5EFF]/15 px-3.5 py-1 text-[11px] font-bold tracking-[0.08em] text-[#93B8FF] uppercase">
            Tek Tedarikçi · Tek Fatura · Tek Muhatap · Tek Sorumluluk
          </div>
          <h1 className="mt-5 text-4xl xl:text-[42px] font-extrabold leading-[1.12] tracking-tight text-white">
            Kurumsal Üretici ve Ürün Tedarikçi Yönetim Portalı
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-[#BFC5CE]">
            EXIMERA kapalı devre tedarik ağına dahil onaylı üreticiler için geliştirilmiş bağımsız
            operasyon platformu. RFQ&apos;dan teklife, 25 kriterli fabrika denetiminden seri üretim WIP
            takibine, QR etiketlemeden hakediş yönetimine kadar tüm süreç tek merkezde.
          </p>

          <div className="mt-8 grid grid-cols-3 gap-4">
            <div className="rounded-xl border border-white/12 bg-white/5 p-4 backdrop-blur-xs">
              <Database className="h-5 w-5 text-[#1F5EFF] mb-2" />
              <div className="text-sm font-bold text-white">Tam İzole Veri</div>
              <div className="mt-1 text-xs text-[#BFC5CE] leading-snug">
                Her üretici yalnızca kendi organizasyon verilerini görür.
              </div>
            </div>
            <div className="rounded-xl border border-white/12 bg-white/5 p-4 backdrop-blur-xs">
              <ShieldCheck className="h-5 w-5 text-[#00A86B] mb-2" />
              <div className="text-sm font-bold text-white">Kapalı Devre Güvenlik</div>
              <div className="mt-1 text-xs text-[#BFC5CE] leading-snug">
                Nihai alıcı ve satış marjı verileri API katmanında filtrelenir.
              </div>
            </div>
            <div className="rounded-xl border border-white/12 bg-white/5 p-4 backdrop-blur-xs">
              <Bot className="h-5 w-5 text-[#93B8FF] mb-2" />
              <div className="text-sm font-bold text-white">8 Türkçe AI Ajanı</div>
              <div className="mt-1 text-xs text-[#BFC5CE] leading-snug">
                Kural tabanlı, açıklanabilir, veritabanına dayalı karar zekâsı.
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-white/12 pt-5 text-xs text-[#BFC5CE]/80">
          <span>© 2025 EXIMERA Supply Chain · Yalnızca Yetkili Üreticiler</span>
          <span>9 Rol RBAC · HMAC-SHA256 Core API</span>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 xl:px-14">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <BrandMark variant="light" />
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-7 shadow-[0_8px_30px_rgba(11,31,58,0.06)]">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#0B1F3A]">Üretici Girişi</h2>
                <p className="mt-1 text-xs text-[#526071]">
                  Kurumsal hesabınızla EXIMERA Üretici Portalına erişin.
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF2FF] text-[#1F5EFF]">
                <Lock className="h-5 w-5" />
              </div>
            </div>

            {error && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                doLogin(email, password);
              }}
              className="mt-5 space-y-4"
            >
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#172033]">
                  Kurumsal E-Posta
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="yetkili@firmaniz.com.tr"
                  className="w-full rounded-lg border border-slate-200 bg-[#F5F7FA] px-3.5 py-2.5 text-sm text-[#172033] focus:border-[#1F5EFF] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F5EFF]/15"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#172033]">
                  Parola
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-200 bg-[#F5F7FA] px-3.5 py-2.5 text-sm text-[#172033] focus:border-[#1F5EFF] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F5EFF]/15"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1F5EFF] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#1749CC] disabled:opacity-60 transition cursor-pointer"
              >
                {loading ? "Oturum Açılıyor..." : "Güvenli Giriş Yap"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
              <span className="text-[#526071]">EXIMERA tedarik ağına katılın:</span>
              <Link
                href="/uretici/kayit"
                className="inline-flex items-center gap-1 font-semibold text-[#1F5EFF] hover:text-[#1749CC]"
              >
                <Building2 className="h-3.5 w-3.5" />
                Yeni Üretici Başvurusu
              </Link>
            </div>
          </div>

          {/* Quick Role & Tenant Isolation Demo Accounts */}
          <div className="mt-5 rounded-2xl border border-slate-200/80 bg-white/90 p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A]">
                <UserCheck className="h-3.5 w-3.5 text-[#00A86B]" />
                Hızlı Demo Rol & İzolasyon Girişi
              </span>
              <span className="font-mono text-[10px] text-[#526071]">Şifre: Eximera2025!</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword("Eximera2025!");
                    doLogin(acc.email, "Eximera2025!");
                  }}
                  className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                    acc.tone === "blue"
                      ? "border-[#1F5EFF]/30 bg-[#EBF2FF]/60 hover:bg-[#EBF2FF] sm:col-span-2"
                      : acc.tone === "green"
                        ? "border-[#00A86B]/30 bg-[#E6F7F0]/60 hover:bg-[#E6F7F0]"
                        : "border-slate-200 bg-slate-50/70 hover:border-[#1F5EFF]/40 hover:bg-white"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0B1F3A]">{acc.label}</span>
                    <span className="text-[10px] font-medium text-[#526071]">{acc.org}</span>
                  </div>
                  <span className="mt-0.5 text-[10px] text-[#526071]">{acc.desc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
