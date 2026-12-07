"use client";

import React, { useEffect, useState } from "react";
import { ClipboardCheck, Plus, Save, Send } from "lucide-react";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  INPUT_CLS,
  KpiCard,
  LABEL_CLS,
  LoadingPanel,
  Modal,
  PageHeader,
  StatusBadge,
  ToastBanner,
} from "@/components/ui/PortalPrimitives";
import { authFetch } from "@/lib/client-auth";

interface AuditRow {
  criterion: { id: string; orderNo: number; sectionTr: string; titleTr: string; descriptionTr: string; weight: number };
  response: {
    id: string;
    selfDeclaration: string;
    selfScore: number;
    evidenceRef: string;
    auditorScore: number | null;
    auditorComment: string;
    nonConformity: string;
    correctiveAction: string;
    capaStatus: string;
  } | null;
}

interface AuditItem {
  id: string;
  factoryId: string;
  auditNo: string;
  auditType: string;
  status: string;
  auditDate: string;
  auditorName: string;
  selfScore100: number;
  auditorScore100: number;
  summaryNote: string;
  submittedAt?: string | null;
  reviewedAt?: string | null;
}

export default function DenetimPage() {
  const [audits, setAudits] = useState<AuditItem[]>([]);
  const [factories, setFactories] = useState<{ id: string; name: string }[]>([]);
  const [activeId, setActiveId] = useState("");
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<AuditRow | null>(null);
  const [openNew, setOpenNew] = useState(false);
  const [onlyCapa, setOnlyCapa] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [editForm, setEditForm] = useState({
    selfScore: "4",
    selfDeclaration: "",
    evidenceRef: "",
    correctiveAction: "",
    capaStatus: "yok",
  });
  const [newForm, setNewForm] = useState({
    factoryId: "",
    auditType: "periyodik",
    auditDate: new Date().toISOString().slice(0, 10),
  });

  async function load(auditId?: string) {
    setLoading(true);
    const qs = auditId ? `?auditId=${encodeURIComponent(auditId)}` : "";
    const res = await authFetch(`/api/manufacturer/audits${qs}`);
    if (res.ok) {
      const d = await res.json();
      setAudits(d.audits || []);
      setFactories(d.factories || []);
      setActiveId(d.activeAuditId || "");
      setRows(d.rows || []);
      if (d.factories?.[0] && !newForm.factoryId) {
        setNewForm((p) => ({ ...p, factoryId: d.factories[0].id }));
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveResponse(e: React.FormEvent) {
    e.preventDefault();
    if (!editing?.response) return;
    const res = await authFetch("/api/manufacturer/audits", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        responseId: editing.response.id,
        selfScore: Number(editForm.selfScore),
        selfDeclaration: editForm.selfDeclaration,
        evidenceRef: editForm.evidenceRef,
        correctiveAction: editForm.correctiveAction,
        capaStatus: editForm.capaStatus,
      }),
    });
    const out = await res.json();
    if (res.ok) {
      setEditing(null);
      setToast({ type: "success", text: `Kriter kaydedildi. Güncel ön beyan puanı: ${out.selfScore100} / 100` });
      load(activeId);
    } else {
      setToast({ type: "error", text: out.error || "Kaydedilemedi." });
    }
  }

  async function createAudit(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/audits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newForm),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenNew(false);
      setToast({ type: "success", text: `Yeni 25 kriterli denetim (${out.auditNo}) başlatıldı.` });
      load(out.id);
    } else {
      setToast({ type: "error", text: out.error || "Denetim başlatılamadı." });
    }
  }

  async function submitAudit() {
    const res = await authFetch("/api/manufacturer/audits/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auditId: activeId }),
    });
    const out = await res.json().catch(() => ({}));
    if (res.ok) {
      setToast({ type: "success", text: `Ön beyan EXIMERA incelemesine gönderildi. Skor: ${out.selfScore100} / 100` });
      load(activeId);
    } else {
      setToast({
        type: "error",
        text: out.blockers?.length
          ? `Eksik kriterler: ${out.blockers.slice(0, 4).map((b: { orderNo: number }) => `#${b.orderNo}`).join(", ")}${out.blockers.length > 4 ? "…" : ""}`
          : out.error || "Denetim gönderilemedi.",
      });
    }
  }

  if (loading) return <LoadingPanel />;

  const activeAudit = audits.find((a) => a.id === activeId);
  const openCapaCount = rows.filter((r) => r.response?.capaStatus === "acik").length;
  const shownRows = onlyCapa ? rows.filter((r) => r.response?.capaStatus === "acik" || r.response?.nonConformity) : rows;
  const declaredCount = rows.filter((r) => (r.response?.selfDeclaration ?? "").trim().length >= 15).length;
  const evidenceMissing = rows.filter((r) => (r.response?.selfScore ?? 0) > 0 && !(r.response?.evidenceRef ?? "").trim()).length;
  const sectionStats = Array.from(new Set(rows.map((r) => r.criterion.sectionTr))).map((section) => {
    const items = rows.filter((r) => r.criterion.sectionTr === section);
    const declared = items.filter((r) => (r.response?.selfDeclaration ?? "").trim().length >= 15).length;
    const avg = items.length > 0 ? items.reduce((sum, r) => sum + (r.response?.selfScore ?? 0), 0) / items.length : 0;
    return { section, total: items.length, declared, avg: Math.round(avg * 10) / 10 };
  });
  const locked = activeAudit ? activeAudit.status !== "on_beyan" : false;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="25 Kriterli Fabrika Denetimim"
        subtitle="Dijital ön değerlendirme (0–5 puan), bağımsız EXIMERA denetçi puanı, otomatik 100 üzerinden skor ve CAPA takibi"
        actions={
          <>
            {audits.length > 0 && (
              <select
                value={activeId}
                onChange={(e) => load(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0B1F3A]"
              >
                {audits.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.auditNo} ({a.auditDate})
                  </option>
                ))}
              </select>
            )}
            <button type="button" onClick={() => setOpenNew(true)} className={BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />
              Yeni Ön Denetim Başlat
            </button>
          </>
        }
      />

      {activeAudit ? (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3.5 md:grid-cols-4">
            <KpiCard label="Üretici Ön Beyan Puanı" value={`${activeAudit.selfScore100} / 100`} subtext="25 kriter × 0-5 ölçek" icon={<ClipboardCheck className="h-4 w-4" />} tone="blue" />
            <KpiCard label="EXIMERA Denetçi Puanı" value={activeAudit.auditorScore100 > 0 ? `${activeAudit.auditorScore100} / 100` : "Bekleniyor"} subtext={activeAudit.auditorName || "Atanmadı"} tone="green" />
            <KpiCard label="Açık Bulgu / CAPA" value={openCapaCount} subtext="Düzeltici faaliyet bekleyen" tone={openCapaCount > 0 ? "amber" : "green"} />
            <KpiCard label="Denetim Durumu" value={<StatusBadge status={activeAudit.status} />} subtext={`Tarih: ${activeAudit.auditDate}`} tone="navy" />
          </div>

          <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[#0B1F3A]">Ön beyan tamamlanma durumu</div>
                <div className="text-[11px] text-[#526071]">
                  {declaredCount}/25 kriter açıklaması · {evidenceMissing} kriterde kanıt eksik · {openCapaCount} açık CAPA
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold tabular-nums text-[#0B1F3A]">%{Math.round((declaredCount / 25) * 100)}</span>
                <button type="button" onClick={submitAudit} disabled={locked || declaredCount < 25 || evidenceMissing > 0} className={BTN_PRIMARY}>
                  <Send className="h-3.5 w-3.5" />
                  {locked ? "İncelemede / Kilitli" : "İncelemeye Gönder"}
                </button>
              </div>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-slate-200">
              <div className="h-1.5 rounded bg-[#1F5EFF] transition-all" style={{ width: `${(declaredCount / 25) * 100}%` }} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {sectionStats.map((st) => (
                <span key={st.section} className="rounded-full border border-slate-200 bg-[#F5F7FA] px-2.5 py-1 text-[10px] font-semibold text-[#526071]">
                  {st.section}: {st.declared}/{st.total} · ort. {st.avg}/5
                </span>
              ))}
            </div>
            {locked && (
              <p className="mt-2 text-[11px] text-amber-700">
                Denetim {activeAudit?.status === "tamamlandi" ? "tamamlandı" : "incelemede"}; ön beyan satırları salt okunurdur.
              </p>
            )}
          </div>

          {activeAudit.summaryNote && (
            <div className="mb-4 rounded-xl border border-[#1F5EFF]/20 bg-[#EBF2FF]/60 px-4 py-3 text-xs text-[#0B1F3A]">
              <strong>Denetçi Özeti:</strong> {activeAudit.summaryNote}
            </div>
          )}

          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs text-[#526071]">
              Başlangıç şablonu (25 kriter · EXIMERA resmi standardına göre yönetici tarafından güncellenebilir).
            </span>
            <button
              type="button"
              onClick={() => setOnlyCapa((v) => !v)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                onlyCapa ? "bg-amber-600 text-white" : "border border-slate-200 bg-white text-[#526071]"
              }`}
            >
              {onlyCapa ? "Tüm 25 Kriteri Göster" : `Sadece CAPA / Bulgular (${openCapaCount})`}
            </button>
          </div>

          <Card noPad>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
                  <tr>
                    <th className="px-4 py-3 w-12">#</th>
                    <th className="px-4 py-3">Bölüm & Kriter</th>
                    <th className="px-3 py-3 text-center">Ön Beyan (0-5)</th>
                    <th className="px-3 py-3 text-center">Denetçi (0-5)</th>
                    <th className="px-4 py-3">Kanıt</th>
                    <th className="px-4 py-3">Bulgu / CAPA</th>
                    <th className="px-4 py-3 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shownRows.map((row) => {
                    const r = row.response;
                    return (
                      <tr key={row.criterion.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-bold text-[#526071]">{row.criterion.orderNo}</td>
                        <td className="px-4 py-3">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#1F5EFF]">{row.criterion.sectionTr}</div>
                          <div className="font-semibold text-[#0B1F3A]">{row.criterion.titleTr}</div>
                          <div className="text-[11px] text-[#526071]">{row.criterion.descriptionTr}</div>
                        </td>
                        <td className="px-3 py-3 text-center font-mono font-bold tabular-nums text-[#0B1F3A]">
                          {r ? `${r.selfScore} / 5` : "—"}
                        </td>
                        <td className="px-3 py-3 text-center font-mono font-bold tabular-nums">
                          {r?.auditorScore !== null && r?.auditorScore !== undefined ? (
                            <span className={r.auditorScore >= 4 ? "text-[#00A86B]" : "text-amber-600"}>
                              {r.auditorScore} / 5
                            </span>
                          ) : (
                            <span className="text-slate-400">Bekliyor</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#526071]">{r?.evidenceRef || "—"}</td>
                        <td className="px-4 py-3 max-w-xs">
                          {r?.nonConformity ? (
                            <div className="space-y-1">
                              <StatusBadge status={r.capaStatus === "kapandi" ? "kapandi" : "acik"} label={r.capaStatus === "kapandi" ? "CAPA Kapandı" : "CAPA Açık"} size="xs" />
                              <div className="text-[11px] text-[#0B1F3A]">{r.nonConformity}</div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#00A86B]">Uygun</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {r && !locked && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(row);
                                setEditForm({
                                  selfScore: String(r.selfScore),
                                  selfDeclaration: r.selfDeclaration || "",
                                  evidenceRef: r.evidenceRef || "",
                                  correctiveAction: r.correctiveAction || "",
                                  capaStatus: r.capaStatus || "yok",
                                });
                              }}
                              className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3A] hover:border-[#1F5EFF] hover:text-[#1F5EFF] cursor-pointer"
                            >
                              Düzenle
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : (
        <Card>
          <p className="py-10 text-center text-sm text-[#526071]">
            Bu organizasyon için henüz fabrika denetimi başlatılmamış. Sağ üstten 25 kriterli ön beyan başlatabilirsiniz.
          </p>
        </Card>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing ? `Kriter #${editing.criterion.orderNo}: ${editing.criterion.titleTr}` : ""}>
        <form onSubmit={saveResponse} className="space-y-3.5 text-xs">
          <p className="rounded-lg bg-slate-50 p-3 text-[#526071]">{editing?.criterion.descriptionTr}</p>
          <div>
            <label className={LABEL_CLS}>Üretici Ön Beyan Puanı (0 – 5)</label>
            <select className={INPUT_CLS} value={editForm.selfScore} onChange={(e) => setEditForm({ ...editForm, selfScore: e.target.value })}>
              <option value="0">0 — Uygulanmıyor / Eksik</option>
              <option value="1">1 — Başlangıç Seviyesi</option>
              <option value="2">2 — Kısmi Uygulama</option>
              <option value="3">3 — Temel Uyum (Geliştirilmeli)</option>
              <option value="4">4 — Güçlü Uyum</option>
              <option value="5">5 — Tam Uyum & Doğrulanmış Kanıt</option>
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Ön Beyan Açıklaması</label>
            <textarea rows={3} className={INPUT_CLS} value={editForm.selfDeclaration} onChange={(e) => setEditForm({ ...editForm, selfDeclaration: e.target.value })} />
          </div>
          <div>
            <label className={LABEL_CLS}>Kanıt Belge / Fotoğraf Referansı</label>
            <input className={INPUT_CLS} value={editForm.evidenceRef} onChange={(e) => setEditForm({ ...editForm, evidenceRef: e.target.value })} placeholder="Örn. ISO-9001-2025.pdf" />
          </div>
          {editing?.response?.auditorComment && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
              <strong>Denetçi Notu:</strong> {editing.response.auditorComment}
            </div>
          )}
          <div>
            <label className={LABEL_CLS}>Düzeltici Faaliyet (CAPA) Planı</label>
            <textarea rows={2} className={INPUT_CLS} value={editForm.correctiveAction} onChange={(e) => setEditForm({ ...editForm, correctiveAction: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditing(null)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}><Save className="h-3.5 w-3.5" />Kaydet & Puanla</button>
          </div>
        </form>
      </Modal>

      <Modal open={openNew} onClose={() => setOpenNew(false)} title="Yeni 25 Kriterli Fabrika Denetimi Başlat">
        <form onSubmit={createAudit} className="space-y-3.5">
          <div>
            <label className={LABEL_CLS}>Fabrika Seçin *</label>
            <select required className={INPUT_CLS} value={newForm.factoryId} onChange={(e) => setNewForm({ ...newForm, factoryId: e.target.value })}>
              {factories.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Denetim Türü</label>
            <select className={INPUT_CLS} value={newForm.auditType} onChange={(e) => setNewForm({ ...newForm, auditType: e.target.value })}>
              <option value="onboarding">Onboarding Ön Denetimi</option>
              <option value="periyodik">Periyodik Yıllık Denetim</option>
              <option value="takip">CAPA Takip Denetimi</option>
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Denetim Tarihi *</label>
            <input type="date" required className={INPUT_CLS} value={newForm.auditDate} onChange={(e) => setNewForm({ ...newForm, auditDate: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenNew(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>25 Kriteri Oluştur</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
