"use client";

import React, { useEffect, useState } from "react";
import {
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
  Webhook,
} from "lucide-react";
import {
  BTN_NAVY,
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  INPUT_CLS,
  LABEL_CLS,
  LoadingPanel,
  Modal,
  PageHeader,
  StatusBadge,
  ToastBanner,
} from "@/components/ui/PortalPrimitives";
import { formatDateTr } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

const REPORT_LIST = [
  { type: "urunler", title: "Ürün Kataloğu Raporu", desc: "HS/GTİP, MOQ, kapasite ve versiyonlar" },
  { type: "kapasite", title: "Fabrika Kapasite Raporu", desc: "Tesis ve hat bazlı kurulu kapasite" },
  { type: "kapasite-kullanim", title: "Kapasite Kullanım Raporu", desc: "Doluluk oranları ve boş kapasite" },
  { type: "rfq", title: "RFQ Raporu", desc: "EXIMERA atanmış talep listesi" },
  { type: "teklifler", title: "Teklif Performans Raporu", desc: "EXW/FCA/FOB ve teklif versiyonları" },
  { type: "siparisler", title: "Sipariş Raporu (EXM-PO)", desc: "Rol bazlı fiyat ve ilerleme dökümü" },
  { type: "uretim", title: "Üretim İlerleme (WIP) Raporu", desc: "12 aşamalı üretim güncellemeleri" },
  { type: "gecikmeler", title: "Üretim Gecikme Raporu", desc: "Kalıcı gecikme ve telafi kayıtları" },
  { type: "numuneler", title: "Numune Raporu", desc: "Kargo takip, revizyon ve onaylar" },
  { type: "kalite", title: "Kalite Kontrol Raporu", desc: "Kabul / red miktarları ve lotlar" },
  { type: "ncr", title: "Uygunsuzluk (NCR) Raporu", desc: "Kök neden ve CAPA kapanışları" },
  { type: "paketleme", title: "Paketleme & CBM Raporu", desc: "Koli, palet, ağırlık ve etiket onayı" },
  { type: "evraklar", title: "Evrak Eksiklik Raporu", desc: "Zorunlu sipariş belgeleri ve OCR" },
  { type: "sertifikalar", title: "Sertifika Geçerlilik Raporu", desc: "Kalan gün ve yenileme uyarıları" },
  { type: "hakedis", title: "Hakediş & Fatura Raporu", desc: "Dinamik ödeme aşamaları (Finans yetkili)" },
];

export default function AyarlarPage() {
  const [tab, setTab] = useState<"kullanicilar" | "raporlar" | "entegrasyon" | "guvenlik" | "veritabani">("entegrasyon");
  const [forbidden, setForbidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<{ membershipId: string; fullName: string; email: string; title: string; roleCode: string; roleNameTr: string; isActive: boolean }[]>([]);
  const [roles, setRoles] = useState<{ code: string; nameTr: string; description: string; permissions: string[] }[]>([]);
  const [events, setEvents] = useState<{ id: string; sourceSystem: string; targetSystem: string; eventType: string; orderReference: string; idempotencyKey: string; status: string; retryCount: number; strippedSensitiveFields: string[]; errorMessage: string | null; transferredAt: string }[]>([]);
  const [logs, setLogs] = useState<{ id: string; userEmail: string; roleCode: string; action: string; entityType: string; entityId: string; severity: string; createdAt: string }[]>([]);
  const [dbConfig, setDbConfig] = useState<Record<string, unknown> | null>(null);
  const [secSettings, setSecSettings] = useState<Record<string, number | boolean> | null>(null);
  const [secDefinitions, setSecDefinitions] = useState<{ key: string; label: string; description: string; type: string; min?: number; max?: number; unit?: string }[]>([]);
  const [secEvents, setSecEvents] = useState<{ id: string; eventType: string; severity: string; email: string | null; ipAddress: string | null; details: Record<string, unknown>; createdAt: string }[]>([]);
  const [secSummary, setSecSummary] = useState<{ total: number; last24h: number; criticalLast24h: number; bySeverity: Record<string, number> } | null>(null);
  const [sessions, setSessions] = useState<{ id: string; clientLabel: string; ipAddress: string; createdAt: string; expiresAt: string; isCurrent: boolean }[]>([]);
  const [secSaving, setSecSaving] = useState(false);
  const [openUser, setOpenUser] = useState(false);
  const [openInvite, setOpenInvite] = useState(false);
  const [inviteForm, setInviteForm] = useState({ email: "", fullName: "", roleCode: "employee", note: "" });
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [pendingInvites, setPendingInvites] = useState<{ id: string; email: string; fullName: string; roleNameTr: string; status: string; expiresAt: string; invitedBy: string }[]>([]);
  const [simResult, setSimResult] = useState<{ rfqCode?: string; strippedSensitiveFields?: string[]; idempotencyKey?: string; duplicate?: boolean; message?: string } | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  const [userForm, setUserForm] = useState({
    fullName: "",
    email: "",
    title: "",
    roleCode: "employee",
    password: "",
  });

  async function load() {
    setLoading(true);
    const [uRes, iRes, invRes] = await Promise.all([
      authFetch("/api/manufacturer/organization/users"),
      authFetch("/api/manufacturer/integration"),
      authFetch("/api/manufacturer/organization/invitations"),
    ]);
    if (uRes.status === 403 && iRes.status === 403) {
      setForbidden(true);
      setLoading(false);
      return;
    }
    if (uRes.ok) {
      const ud = await uRes.json();
      setMembers(ud.users || []);
      setRoles(ud.roles || []);
    }
    if (iRes.ok) {
      const idata = await iRes.json();
      setEvents(idata.events || []);
      setLogs(idata.auditLogs || []);
      setDbConfig(idata.dbConfig || null);
    }
    if (invRes.ok) {
      const invData = await invRes.json();
      setPendingInvites((invData.invitations || []).filter((x: { status: string }) => x.status === "bekliyor"));
    }
    setLoading(false);
  }

  useEffect(() => {
    const apply = (t: string | null) => {
      if (t === "kullanicilar" || t === "raporlar" || t === "veritabani" || t === "entegrasyon" || t === "guvenlik") setTab(t);
      else setTab("entegrasyon");
    };
    if (typeof window !== "undefined") {
      apply(new URLSearchParams(window.location.search).get("tab"));
      const handler = (e: Event) => apply((e as CustomEvent<string>).detail);
      window.addEventListener("exm:tab", handler);
      load();
      loadSecurity();
      return () => window.removeEventListener("exm:tab", handler);
    }
    load();
    loadSecurity();
  }, []);

  async function loadSecurity() {
    const [sRes, eRes, ssRes] = await Promise.all([
      authFetch("/api/manufacturer/settings"),
      authFetch("/api/manufacturer/security/events?limit=60&days=30"),
      authFetch("/api/manufacturer/auth/sessions"),
    ]);
    if (sRes.ok) {
      const sd = await sRes.json();
      setSecSettings(sd.effective || null);
      setSecDefinitions(sd.definitions || []);
    }
    if (eRes.ok) {
      const ed = await eRes.json();
      setSecEvents(ed.events || []);
      setSecSummary(ed.summary || null);
    }
    if (ssRes.ok) {
      const sd = await ssRes.json();
      setSessions(sd.sessions || []);
    }
  }

  async function saveSecuritySettings(e: React.FormEvent) {
    e.preventDefault();
    if (!secSettings) return;
    setSecSaving(true);
    const res = await authFetch("/api/manufacturer/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updates: secSettings }),
    });
    setSecSaving(false);
    if (res.ok) {
      const d = await res.json();
      setSecSettings(d.effective || secSettings);
      setToast({ type: "success", text: "Güvenlik ayarları güncellendi." });
      loadSecurity();
    } else {
      const d = await res.json().catch(() => ({}));
      setToast({ type: "error", text: d.error || "Ayarlar kaydedilemedi." });
    }
  }

  async function revokeSessions(scope: "single" | "others" | "all", id?: string) {
    const res = await authFetch("/api/manufacturer/auth/sessions", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(scope === "single" ? { id } : scope === "others" ? { others: true } : { all: true }),
    });
    if (res.ok) {
      const d = await res.json();
      if (d.signedOut) {
        window.location.href = "/giris";
        return;
      }
      setToast({ type: "success", text: `${d.revoked} oturum kapatıldı.` });
      loadSecurity();
    } else {
      const d = await res.json().catch(() => ({}));
      setToast({ type: "error", text: d.error || "Oturum kapatılamadı." });
    }
  }

  async function createInvite(e: React.FormEvent) {
    e.preventDefault();
    setInviteLink(null);
    const res = await authFetch("/api/manufacturer/organization/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(inviteForm),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setToast({ type: "error", text: d.error || "Davet oluşturulamadı." });
      return;
    }
    const link = `${window.location.origin}${d.invitePath}`;
    setInviteLink(link);
    setInviteEmail(d.email || inviteForm.email);
    setToast({ type: "success", text: "Davet oluşturuldu. Bağlantı yalnızca bir kez gösterilir." });
    load();
  }

  async function cancelInvite(id: string) {
    const res = await authFetch("/api/manufacturer/organization/invitations", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      setToast({ type: "success", text: "Davet iptal edildi." });
      load();
    } else {
      const d = await res.json().catch(() => ({}));
      setToast({ type: "error", text: d.error || "Davet iptal edilemedi." });
    }
  }

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/organization/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(userForm),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenUser(false);
      setUserForm({ fullName: "", email: "", title: "", roleCode: "employee", password: "" });
      setToast({ type: "success", text: "Yeni firma kullanıcısı eklendi." });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Kullanıcı eklenemedi." });
    }
  }

  async function changeRole(membershipId: string, roleCode: string) {
    const res = await authFetch("/api/manufacturer/organization/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ membershipId, roleCode }),
    });
    if (res.ok) {
      setToast({ type: "success", text: "Kullanıcı rolü güncellendi." });
      load();
    }
  }

  async function simulateCoreSync(reuseKey?: string) {
    const res = await authFetch("/api/manufacturer/integration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "simulate_core_sync", ...(reuseKey ? { idempotencyKey: reuseKey } : {}) }),
    });
    const out = await res.json();
    if (res.ok) {
      setSimResult(out);
      setToast({
        type: out.duplicate ? "info" : "success",
        text: out.duplicate
          ? out.message
          : `EXIMERA CORE HMAC-SHA256 imzalı RFQ (${out.rfqCode}) alındı; ${out.strippedSensitiveFields?.length ?? 0} yasaklı alıcı/marj alanı otomatik silindi!`,
      });
      load();
    }
  }

  async function retryEvent(eventId: string) {
    const res = await authFetch("/api/manufacturer/integration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "retry_event", eventId }),
    });
    if (res.ok) {
      setToast({ type: "success", text: "Başarısız senkronizasyon yeniden denendi ve başarıyla tamamlandı." });
      load();
    }
  }

  if (loading) return <LoadingPanel />;

  if (forbidden) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <Lock className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold text-[#0B1F3A]">Yönetici Yetkisi Gerekli (403)</h1>
        <p className="mt-2 text-sm text-[#526071]">Kullanıcı ve sistem ayarları yalnızca <strong>Firma Sahibi (Manufacturer Owner)</strong> tarafından yönetilebilir.</p>
      </div>
    );
  }

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Sistem Ayarları, RBAC & EXIMERA Entegrasyon"
        subtitle="9 rollü yetkilendirme, 15 Excel/CSV rapor, HMAC-SHA256 Core API, idempotency, audit loglar ve yedekleme"
      />

      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          ["kullanicilar", `Kullanıcılar & Roller (${members.length})`, Users],
          ["raporlar", "Raporlama & CSV (15)", FileSpreadsheet],
          ["entegrasyon", "EXIMERA CORE API", Webhook],
          ["guvenlik", `Güvenlik & Oturumlar${secSummary && secSummary.criticalLast24h > 0 ? ` (${secSummary.criticalLast24h})` : ""}`, ShieldCheck],
          ["veritabani", "Veritabanı, Yedek & Audit Log", Database],
        ].map(([k, lbl, Icon]) => {
          const Ic = Icon as React.ComponentType<{ className?: string }>;
          return (
            <button
              key={k as string}
              type="button"
              onClick={() => setTab(k as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                tab === k ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"
              }`}
            >
              <Ic className="h-3.5 w-3.5" />{lbl as string}
            </button>
          );
        })}
      </div>

      {tab === "kullanicilar" && (
        <div className="space-y-5">
          <Card
            title="Organizasyon Kullanıcıları"
            subtitle="Her API aksiyonu backend seviyesinde session organizasyon ID ve rol yetkisine göre doğrulanır."
            headerRight={
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { setOpenInvite(true); setInviteLink(null); }} className={BTN_NAVY}>
                  <KeyRound className="h-3.5 w-3.5" />Davet Bağlantısı
                </button>
                <button type="button" onClick={() => setOpenUser(true)} className={BTN_PRIMARY}>
                  <Plus className="h-3.5 w-3.5" />Yeni Kullanıcı Ekle
                </button>
              </div>
            }
            noPad
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
                  <tr>
                    <th className="px-5 py-3">Ad Soyad & Unvan</th>
                    <th className="px-4 py-3">E-Posta</th>
                    <th className="px-4 py-3">Firma Rolü (RBAC)</th>
                    <th className="px-5 py-3">Durum</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((m) => (
                    <tr key={m.membershipId}>
                      <td className="px-5 py-3">
                        <div className="font-bold text-[#0B1F3A]">{m.fullName}</div>
                        <div className="text-[10px] text-[#526071]">{m.title || "—"}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">{m.email}</td>
                      <td className="px-4 py-3">
                        <select
                          value={m.roleCode}
                          onChange={(e) => changeRole(m.membershipId, e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#0B1F3A]"
                        >
                          {roles.map((r) => (
                            <option key={r.code} value={r.code}>{r.nameTr} ({r.permissions.length} yetki)</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-3"><StatusBadge status={m.isActive ? "aktif" : "pasif"} size="xs" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {pendingInvites.length > 0 && (
            <Card
              title={`Bekleyen Davetler (${pendingInvites.length})`}
              subtitle="Tek kullanımlık bağlantılar · 72 saat geçerlilik · kabul edildiğinde otomatik üyelik"
              noPad
            >
              <div className="divide-y divide-slate-100">
                {pendingInvites.map((inv) => (
                  <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                    <div>
                      <div className="font-semibold text-[#0B1F3A]">{inv.fullName} <span className="font-normal text-[#526071]">· {inv.email}</span></div>
                      <div className="text-[10px] text-[#526071]">{inv.roleNameTr} · davet eden {inv.invitedBy} · bitiş {formatDateTr(inv.expiresAt)}</div>
                    </div>
                    <button type="button" onClick={() => cancelInvite(inv.id)} className="rounded border border-red-200 px-2 py-1 text-[10px] font-bold text-red-700 cursor-pointer">
                      İptal Et
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card title="9 Kurumsal Üretici Rolü Özeti">
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 text-xs">
              {roles.map((r) => (
                <div key={r.code} className="rounded-xl border border-slate-100 bg-[#F5F7FA] p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0B1F3A]">{r.nameTr}</span>
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#1F5EFF]">{r.permissions.length} yetki</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#526071]">{r.description}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === "raporlar" && (
        <div className="grid gap-3.5 sm:grid-cols-2 md:grid-cols-3">
          {REPORT_LIST.map((r) => (
            <div key={r.type} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#0B1F3A] truncate">{r.title}</div>
                <div className="mt-0.5 text-[11px] text-[#526071] truncate">{r.desc}</div>
              </div>
              <AuthDownloadLink
                href={`/api/manufacturer/reports/${r.type}`}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#EBF2FF] px-2.5 py-1.5 text-[11px] font-semibold text-[#1749CC] hover:bg-[#1F5EFF] hover:text-white transition"
              >
                <Download className="h-3.5 w-3.5" />CSV
              </AuthDownloadLink>
            </div>
          ))}
        </div>
      )}

      {tab === "entegrasyon" && (
        <div className="space-y-5">
          <Card
            title="EXIMERA CORE ↔ Manufacturer Portal API Testi"
            subtitle="HMAC-SHA256 imza, timestamp/nonce replay koruması, idempotency key ve alıcı/marj anonimleştirme filtresi"
            headerRight={
              <div className="flex gap-2">
                {simResult?.idempotencyKey && (
                  <button type="button" onClick={() => simulateCoreSync(simResult.idempotencyKey)} className={BTN_SECONDARY}>
                    Aynı Idempotency Key Test Et
                  </button>
                )}
                <button type="button" onClick={() => simulateCoreSync()} className={BTN_PRIMARY}>
                  <Webhook className="h-3.5 w-3.5" />CORE RFQ Senkronizasyonu Simüle Et
                </button>
              </div>
            }
          >
            <div className="text-xs text-[#526071] leading-relaxed">
              <strong>Veri Akışı:</strong>{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-[#0B1F3A]">
                EXIMERA CORE → HMAC-SHA256 API → Anonimleştirme Filtresi → Manufacturer Portal API → İzole Veritabanı
              </code>
            </div>
            {simResult && (
              <div className="mt-3 rounded-xl border border-[#00A86B]/30 bg-[#E6F7F0] p-3.5 text-xs text-[#006640]">
                {simResult.duplicate ? (
                  <div><strong>Idempotency Koruması Başarılı:</strong> {simResult.message}</div>
                ) : (
                  <div>
                    <div className="font-bold">✅ İmzalı Aktarım Başarılı — Yeni RFQ: {simResult.rfqCode}</div>
                    <div className="mt-1">
                      <strong>Otomatik Silinen Yasaklı Alanlar:</strong>{" "}
                      <span className="font-mono">{(simResult.strippedSensitiveFields || []).join(", ")}</span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10px]">Idempotency-Key: {simResult.idempotencyKey}</div>
                  </div>
                )}
              </div>
            )}
          </Card>

          <Card title="Entegrasyon & Senkronizasyon Logları (Retry & Reconciliation)" noPad>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
                  <tr>
                    <th className="px-5 py-3">Yön & Olay</th>
                    <th className="px-4 py-3">Referans & Idempotency</th>
                    <th className="px-4 py-3">Filtrelenen Hassas Alanlar</th>
                    <th className="px-4 py-3">Durum</th>
                    <th className="px-5 py-3 text-right">Retry</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-5 py-3">
                        <div className="font-mono font-bold text-[#0B1F3A]">{ev.eventType}</div>
                        <div className="text-[10px] text-[#526071]">{ev.sourceSystem} → {ev.targetSystem}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-[#1F5EFF] font-semibold">{ev.orderReference || "—"}</div>
                        <div className="font-mono text-[10px] text-[#526071] truncate max-w-[200px]">{ev.idempotencyKey}</div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        {ev.strippedSensitiveFields?.length > 0 ? (
                          <span className="font-mono text-[10px] text-[#007A4D]">
                            🛡️ {ev.strippedSensitiveFields.join(", ")}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[10px]">—</span>
                        )}
                        {ev.errorMessage && <div className="mt-1 text-[10px] text-red-600">{ev.errorMessage}</div>}
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={ev.status} size="xs" /></td>
                      <td className="px-5 py-3 text-right">
                        {ev.status === "hata" ? (
                          <button type="button" onClick={() => retryEvent(ev.id)} className="inline-flex items-center gap-1 rounded bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200 cursor-pointer">
                            <RefreshCw className="h-3 w-3" />Tekrar Dene ({ev.retryCount})
                          </button>
                        ) : (
                          <span className="text-[10px] text-[#526071] tabular-nums">{formatDateTr(ev.transferredAt)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === "guvenlik" && (
        <div className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <Card
              title="Oturum, Parola & Kilit Politikası"
              subtitle="system_settings · organizasyon bazlı override (global varsayılanın üzerine yazar)"
              headerRight={<ShieldCheck className="h-4 w-4 text-[#00A86B]" />}
            >
              {!secSettings ? (
                <p className="text-xs text-[#526071]">Ayarlar yüklenemedi veya yetkiniz yok.</p>
              ) : (
                <form onSubmit={saveSecuritySettings} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {secDefinitions
                      .filter((d) => d.type !== "boolean")
                      .map((d) => (
                        <div key={d.key}>
                          <label className={LABEL_CLS}>
                            {d.label} {d.unit ? <span className="text-[#526071]">({d.unit})</span> : null}
                          </label>
                          <input
                            type="number"
                            min={d.min}
                            max={d.max}
                            className={INPUT_CLS}
                            value={Number(secSettings[d.key] ?? 0)}
                            onChange={(e) =>
                              setSecSettings({ ...secSettings, [d.key]: Number(e.target.value) })
                            }
                          />
                          <p className="mt-1 text-[10px] leading-snug text-[#526071]">{d.description}</p>
                        </div>
                      ))}
                  </div>
                  {secDefinitions
                    .filter((d) => d.type === "boolean")
                    .map((d) => (
                      <label key={d.key} className="flex items-start gap-2 rounded-lg bg-[#F5F7FA] p-3 text-xs text-[#0B1F3A]">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 accent-[#1F5EFF]"
                          checked={Boolean(secSettings[d.key])}
                          onChange={(e) => setSecSettings({ ...secSettings, [d.key]: e.target.checked })}
                        />
                        <span>
                          <strong>{d.label}</strong>
                          <span className="block text-[10px] text-[#526071]">{d.description}</span>
                        </span>
                      </label>
                    ))}
                  <div className="flex justify-end pt-1">
                    <button type="submit" disabled={secSaving} className={BTN_PRIMARY}>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {secSaving ? "Kaydediliyor…" : "Ayarları Kaydet"}
                    </button>
                  </div>
                </form>
              )}
            </Card>

            <Card
              title="Aktif Oturumlar"
              subtitle="Cihaz bazlı oturum takibi · şüpheli oturumları anında sonlandırın"
              headerRight={
                <button type="button" onClick={() => revokeSessions("others")} className={BTN_SECONDARY}>
                  <KeyRound className="h-3.5 w-3.5" />Diğerlerini Kapat
                </button>
              }
            >
              <div className="space-y-2">
                {sessions.length === 0 && <p className="text-xs text-[#526071]">Aktif oturum bulunamadı.</p>}
                {sessions.map((ss) => (
                  <div key={ss.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 text-xs">
                    <div>
                      <div className="font-semibold text-[#0B1F3A]">
                        {ss.clientLabel} {ss.isCurrent && <span className="ml-1 rounded bg-[#00A86B]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#007A4D]">BU OTURUM</span>}
                      </div>
                      <div className="text-[10px] text-[#526071]">
                        {ss.ipAddress || "IP yok"} · {formatDateTr(ss.createdAt)} · bitiş {formatDateTr(ss.expiresAt)}
                      </div>
                    </div>
                    <button type="button" onClick={() => revokeSessions("single", ss.id)} className="rounded border border-red-200 px-2 py-1 text-[10px] font-bold text-red-700 cursor-pointer">
                      Kapat
                    </button>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => revokeSessions("all")} className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-red-700 cursor-pointer">
                <Lock className="h-3.5 w-3.5" />Tüm oturumları kapat ve çıkış yap
              </button>
            </Card>
          </div>

          <Card
            title="Güvenlik Olayları (security_events)"
            subtitle={`Son 30 gün · ${secSummary?.total ?? 0} olay · son 24 saat ${secSummary?.last24h ?? 0} · kritik ${secSummary?.criticalLast24h ?? 0}`}
            headerRight={<ShieldAlert className="h-4 w-4 text-[#1F5EFF]" />}
            noPad
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
                  <tr>
                    <th className="px-5 py-2.5">Tarih</th>
                    <th className="px-4 py-2.5">Olay</th>
                    <th className="px-4 py-2.5">Kullanıcı / IP</th>
                    <th className="px-4 py-2.5">Detay</th>
                    <th className="px-5 py-2.5">Seviye</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {secEvents.length === 0 && (
                    <tr><td colSpan={5} className="px-5 py-4 text-center text-[#526071]">Kayıt yok.</td></tr>
                  )}
                  {secEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-5 py-2.5 tabular-nums text-[#526071]">{formatDateTr(ev.createdAt)}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#0B1F3A]">{ev.eventType}</td>
                      <td className="px-4 py-2.5">{ev.email || "anonim"} <span className="text-[#526071]">· {ev.ipAddress || "-"}</span></td>
                      <td className="max-w-[260px] truncate px-4 py-2.5 font-mono text-[10px] text-[#526071]">{JSON.stringify(ev.details)}</td>
                      <td className="px-5 py-2.5">
                        <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${ev.severity === "critical" ? "bg-red-100 text-red-700" : ev.severity === "warning" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
                          {ev.severity}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === "veritabani" && (
        <div className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <Card
              title="Taşınabilir Veritabanı & Yedekleme"
              subtitle="PostgreSQL (aktif sandbox) · SQLite (data/eximera-manufacturer.db WAL) · MySQL 8 uyumlu Drizzle şeması"
              headerRight={
                <AuthDownloadLink href="/api/manufacturer/integration?export=backup" className={BTN_NAVY}>
                  <Download className="h-3.5 w-3.5" />JSON Yedek İndir
                </AuthDownloadLink>
              }
            >
              <div className="space-y-2.5 text-xs text-[#526071]">
                <div className="rounded-lg bg-[#F5F7FA] p-3 font-mono text-[11px] text-[#0B1F3A]">
                  <div>Aktif ORM: Drizzle ORM (59 normalize tablo)</div>
                  <div>SQLite Hedef: data/eximera-manufacturer.db (WAL, busy_timeout=5000, foreign_keys=ON)</div>
                  <div>MySQL Hedef: InnoDB · utf8mb4_unicode_ci</div>
                  <div>Dosya Depolama: storage/manufacturer/organizations/&#123;orgId&#125;/</div>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-[#007A4D] font-semibold">
                  <ShieldCheck className="h-4 w-4" />
                  Forwarder, Sigorta, Gözetim, Gümrük, Lab ve Depo portalları tamamen ayrılmıştır.
                </div>
                {dbConfig && (
                  <div className="text-[11px]">
                    <strong>Yedekleme Politikası:</strong> Günlük (14 gün), Haftalık (8 hafta), Aylık (12 ay).
                  </div>
                )}
              </div>
            </Card>

            <Card title="Güvenlik & İzolasyon Denetim Listesi">
              <ul className="space-y-2 text-xs text-[#0B1F3A]">
                {[
                  "Session tabanlı organization_id izolasyonu (istemci ID'si reddedilir)",
                  "scrypt parola hashleme + SHA-256 oturum token hash + HttpOnly cookie",
                  "9 rol backend RBAC kontrolü (Üretim Müdürü → Finans HTTP 403)",
                  "Nihai alıcı ve EXIMERA satış fiyatı şema + API seviyesinde sıfır",
                  "Private dosya indirme API'sinde path traversal & cross-org koruması",
                  "AI asistanlarında organizasyon & rol izolasyonu + insan onayı kapısı",
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#00A86B] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card title="Güvenlik & Denetim Logları (audit_logs)" noPad>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
                  <tr>
                    <th className="px-5 py-2.5">Tarih</th>
                    <th className="px-4 py-2.5">Aksiyon</th>
                    <th className="px-4 py-2.5">Kullanıcı / Rol</th>
                    <th className="px-4 py-2.5">Varlık</th>
                    <th className="px-5 py-2.5">Seviye</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-5 py-2.5 tabular-nums text-[#526071]">{formatDateTr(l.createdAt)}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#0B1F3A]">{l.action}</td>
                      <td className="px-4 py-2.5">{l.userEmail || "system"} <span className="text-[#526071]">({l.roleCode})</span></td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[#526071]">{l.entityType} {l.entityId ? `· ${l.entityId}` : ""}</td>
                      <td className="px-5 py-2.5">
                        <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${l.severity === "security" ? "bg-red-100 text-red-700" : l.severity === "warning" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
                          {l.severity}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <Modal open={openInvite} onClose={() => setOpenInvite(false)} title="Davet Bağlantısı Oluştur">
        <form onSubmit={createInvite} className="space-y-3">
          <div><label className={LABEL_CLS}>Ad Soyad *</label><input required minLength={3} className={INPUT_CLS} value={inviteForm.fullName} onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Kurumsal E-Posta *</label><input type="email" required className={INPUT_CLS} value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} /></div>
          <div>
            <label className={LABEL_CLS}>Rol (RBAC) *</label>
            <select className={INPUT_CLS} value={inviteForm.roleCode} onChange={(e) => setInviteForm({ ...inviteForm, roleCode: e.target.value })}>
              {roles.map((r) => <option key={r.code} value={r.code}>{r.nameTr}</option>)}
            </select>
          </div>
          <div><label className={LABEL_CLS}>Not</label><input maxLength={200} className={INPUT_CLS} value={inviteForm.note} onChange={(e) => setInviteForm({ ...inviteForm, note: e.target.value })} /></div>
          <p className="rounded-lg bg-[#F5F7FA] p-2.5 text-[11px] text-[#526071]">
            Davet bağlantısı tek kullanımlıktır, 72 saat geçerlidir ve e-posta gönderimi yapılmaz — bağlantıyı güvenli bir kanaldan iletin.
          </p>
          {inviteLink && (
            <div className="rounded-lg border border-[#00A86B]/40 bg-[#00A86B]/5 p-2.5">
              <div className="text-[10px] font-bold uppercase text-[#007A4D]">Tek kullanımlık bağlantı · {inviteEmail}</div>
              <div className="mt-1 break-all font-mono text-[10px] text-[#0B1F3A]">{inviteLink}</div>
              <button type="button" onClick={() => navigator.clipboard?.writeText(inviteLink)} className="mt-1.5 text-[10px] font-bold text-[#1F5EFF] cursor-pointer">Bağlantıyı kopyala</button>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenInvite(false)} className={BTN_SECONDARY}>Kapat</button>
            <button type="submit" className={BTN_PRIMARY}>Davet Oluştur</button>
          </div>
        </form>
      </Modal>

      <Modal open={openUser} onClose={() => setOpenUser(false)} title="Yeni Firma Kullanıcısı Ekle">
        <form onSubmit={createUser} className="space-y-3">
          <div><label className={LABEL_CLS}>Ad Soyad *</label><input required className={INPUT_CLS} value={userForm.fullName} onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Kurumsal E-Posta *</label><input type="email" required className={INPUT_CLS} value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Unvan</label><input className={INPUT_CLS} value={userForm.title} onChange={(e) => setUserForm({ ...userForm, title: e.target.value })} /></div>
          <div>
            <label className={LABEL_CLS}>Rol (RBAC) *</label>
            <select className={INPUT_CLS} value={userForm.roleCode} onChange={(e) => setUserForm({ ...userForm, roleCode: e.target.value })}>
              {roles.map((r) => <option key={r.code} value={r.code}>{r.nameTr}</option>)}
            </select>
          </div>
          <div><label className={LABEL_CLS}>Geçici Parola (Politika: en az 10 karakter, büyük/küçük harf + rakam) *</label><input type="password" required minLength={10} className={INPUT_CLS} value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenUser(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Kullanıcı Oluştur</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
