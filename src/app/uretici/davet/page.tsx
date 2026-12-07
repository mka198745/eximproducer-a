"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Lock, Mail, ShieldCheck, UserRound } from "lucide-react";
import { BTN_PRIMARY, INPUT_CLS, LABEL_CLS } from "@/components/ui/PortalPrimitives";
import { saveSessionToken } from "@/lib/client-auth";

/** İstemci tarafı kaba güç göstergesi — asıl doğrulama sunucuda (security/policy). */
function passwordStrength(password: string): number {
  if (!password) return 0;
  let score = Math.min(40, password.length * 4);
  if (/[a-z]/.test(password)) score += 10;
  if (/[A-Z]/.test(password)) score += 15;
  if (/[0-9]/.test(password)) score += 15;
  if (/[^A-Za-z0-9]/.test(password)) score += 20;
  return Math.max(0, Math.min(100, score));
}

type Preview = {
  email: string;
  fullName: string;
  roleCode: string;
  roleNameTr: string;
  organizationName: string;
  invitedBy: string;
  expiresAt: string;
  userExists: boolean;
  existingFullName: string | null;
};

export default function DavetPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fullName, setFullName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const t = new URLSearchParams(window.location.search).get("token");
      if (cancelled) return;
      if (!t) {
        setLoadError("Davet bağlantısı eksik. Lütfen e-postanızdaki bağlantıyı kullanın.");
        setLoading(false);
        return;
      }
      setToken(t);
      try {
        const res = await fetch(`/api/manufacturer/auth/accept-invite?token=${encodeURIComponent(t)}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(data.error || "Davet bağlantısı geçersiz veya süresi dolmuş.");
        } else {
          setPreview(data);
          setFullName(data.fullName || "");
        }
      } catch {
        if (!cancelled) setLoadError("Sunucuya ulaşılamadı. Lütfen tekrar deneyin.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const strength = useMemo(() => passwordStrength(password), [password]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !preview) return;
    setFormError(null);

    if (!preview.userExists) {
      if (password.length < 10) {
        setFormError("Parola en az 10 karakter olmalıdır.");
        return;
      }
      if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
        setFormError("Parola en az bir büyük harf, bir küçük harf ve bir rakam içermelidir.");
        return;
      }
      if (password !== confirm) {
        setFormError("Parolalar birbiriyle eşleşmiyor.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/manufacturer/auth/accept-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          token,
          fullName: fullName.trim() || undefined,
          ...(preview.userExists
            ? { currentPassword }
            : { password }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Davet kabul edilemedi.");
        setSubmitting(false);
        return;
      }
      if (data.token) saveSessionToken(data.token);
      setDone(true);
      router.push("/uretici/panel/genel-bakis");
    } catch {
      setFormError("Sunucuya ulaşılamadı. Lütfen tekrar deneyin.");
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-[#F5F7FA] md:grid-cols-12">
      <aside className="hidden flex-col justify-between bg-[#0B1F3A] p-10 text-white md:col-span-5 md:flex">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold tracking-[0.2em] text-[#BFC5CE]">
            <span className="inline-block h-6 w-1 rounded bg-[#1F5EFF]" />
            EXIMERA
          </div>
          <h1 className="mt-10 text-3xl font-bold leading-tight">
            Üretici Portalına
            <br />
            davet edildiniz
          </h1>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#BFC5CE]">
            Güvenli davet bağlantısı tek kullanımlıktır ve kısa süre içinde geçerliliğini yitirir.
            Parolanızı yalnızca bu ekranda belirleyin; kimseyle paylaşmayın.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-[#BFC5CE]">
            {[
              "scrypt parola hashleme",
              "Organizasyon bazlı RBAC izolasyonu",
              "Şüpheli oturumlar için anında iptal",
            ].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#00A86B]" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-[11px] text-[#526071]">© {new Date().getFullYear()} EXIMERA · Manufacturer Portal</p>
      </aside>

      <main className="flex items-center justify-center p-6 md:col-span-7">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
          {loading && (
            <div className="flex items-center gap-2 text-sm text-[#526071]">
              <Loader2 className="h-4 w-4 animate-spin" /> Davet kontrol ediliyor…
            </div>
          )}

          {!loading && loadError && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-[#0B1F3A]">Davet kullanılamıyor</h2>
              <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{loadError}</p>
              <Link href="/uretici/giris" className={BTN_PRIMARY}>
                Giriş ekranına dön
              </Link>
            </div>
          )}

          {!loading && !loadError && preview && !done && (
            <>
              <h2 className="text-lg font-bold text-[#0B1F3A]">Daveti tamamla</h2>
              <p className="mt-1 text-xs text-[#526071]">
                {preview.organizationName} · {preview.roleNameTr} rolü
              </p>

              <div className="mt-4 space-y-2 rounded-lg bg-[#F5F7FA] p-3 text-xs text-[#0B1F3A]">
                <div className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 text-[#1F5EFF]" />
                  <span className="font-semibold">{preview.email}</span>
                </div>
                <div className="text-[11px] text-[#526071]">
                  Davet eden: {preview.invitedBy} · Geçerlilik:{" "}
                  {new Date(preview.expiresAt).toLocaleString("tr-TR")}
                </div>
              </div>

              <form onSubmit={submit} className="mt-5 space-y-3">
                <div>
                  <label className={LABEL_CLS}>
                    <UserRound className="mr-1 inline h-3.5 w-3.5" />Ad Soyad
                  </label>
                  <input
                    className={INPUT_CLS}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    minLength={3}
                    required
                  />
                </div>

                {preview.userExists ? (
                  <div>
                    <label className={LABEL_CLS}>Mevcut Parolanız</label>
                    <input
                      type="password"
                      className={INPUT_CLS}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                    />
                    <p className="mt-1 text-[10px] text-[#526071]">
                      Bu e-posta ile bir EXIMERA hesabı var. Üyeliği eklemek için parolanızı doğrulayın.
                    </p>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className={LABEL_CLS}>
                        <Lock className="mr-1 inline h-3.5 w-3.5" />Yeni Parola
                      </label>
                      <input
                        type="password"
                        className={INPUT_CLS}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        autoComplete="new-password"
                      />
                      {password.length > 0 && (
                        <div className="mt-1.5">
                          <div className="h-1 w-full overflow-hidden rounded bg-slate-200">
                            <div
                              className={`h-1 rounded transition-all ${
                                strength >= 75 ? "bg-[#00A86B]" : strength >= 50 ? "bg-[#F0A500]" : "bg-red-500"
                              }`}
                              style={{ width: `${Math.max(8, strength)}%` }}
                            />
                          </div>
                          <p className="mt-1 text-[10px] text-[#526071]">
                            {strength >= 75 ? "Güçlü" : strength >= 50 ? "Orta" : "Zayıf"} · en az 10 karakter,
                            büyük/küçük harf ve rakam
                          </p>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Yeni Parola (tekrar)</label>
                      <input
                        type="password"
                        className={INPUT_CLS}
                        value={confirm}
                        onChange={(e) => setConfirm(e.target.value)}
                        required
                        autoComplete="new-password"
                      />
                    </div>
                  </>
                )}

                {formError && <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}

                <button type="submit" disabled={submitting} className={`${BTN_PRIMARY} w-full justify-center`}>
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  {submitting ? "Kaydediliyor…" : "Daveti Kabul Et"}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
