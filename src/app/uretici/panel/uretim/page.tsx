"use client";

import React, { useEffect, useState } from "react";
import { Activity, AlertTriangle, CalendarClock, Download, Lock, Plus } from "lucide-react";
import {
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
import { formatDateTr, formatNumber } from "@/lib/manufacturer-db/adapter";
import { PRODUCTION_STAGES } from "@/lib/security/rbac";
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

interface PoItem {
  id: string;
  poNumber: string;
  productName: string;
  quantity: number;
  unit: string;
  productionStartDate: string;
  productionEndDate: string;
  confirmedDeliveryDate: string;
  progressPct: number;
  currentStage: string;
  status: string;
  sampleRequired: boolean;
  sampleApproved: boolean;
  lineId: string | null;
}

interface WipUpdate {
  id: string;
  poNumber: string;
  stageNameTr: string;
  completionPct: number;
  producedQty: number;
  remainingQty: number;
  unit: string;
  note: string;
  delayReason: string;
  updatedBy: string;
  createdAt: string;
}

interface DelayItem {
  id: string;
  poNumber: string;
  originalEndDate: string;
  estimatedNewEndDate: string;
  delayDays: number;
  reasonCategory: string;
  reasonDetail: string;
  affectedOrders: string;
  alternativePlan: string;
  notifiedEximera: boolean;
  status: string;
  reportedBy: string;
  createdAt: string;
}

export default function UretimPage() {
  const [orders, setOrders] = useState<PoItem[]>([]);
  const [updates, setUpdates] = useState<WipUpdate[]>([]);
  const [delays, setDelays] = useState<DelayItem[]>([]);
  const [lines, setLines] = useState<{ id: string; lineCode: string; name: string }[]>([]);
  const [tab, setTab] = useState<"wip" | "takvim" | "gecikme">("wip");
  const [loading, setLoading] = useState(true);
  const [openWip, setOpenWip] = useState(false);
  const [openDelay, setOpenDelay] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error" | "warning"; text: string } | null>(null);

  const [wipForm, setWipForm] = useState({
    orderId: "",
    stageCode: "uretim_75",
    completionPct: "75",
    producedQty: "0",
    note: "",
    delayReason: "",
  });

  const [delayForm, setDelayForm] = useState({
    orderId: "",
    estimatedNewEndDate: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
    reasonCategory: "hammadde",
    reasonDetail: "",
    alternativePlan: "",
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/production");
    if (res.ok) {
      const d = await res.json();
      setOrders(d.orders || []);
      setUpdates(d.updates || []);
      setDelays(d.delays || []);
      setLines(d.lines || []);
      if (d.orders?.[0]) {
        setWipForm((p) => (p.orderId ? p : { ...p, orderId: d.orders[0].id }));
        setDelayForm((p) => (p.orderId ? p : { ...p, orderId: d.orders[0].id }));
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    const apply = (t: string | null) => {
      if (t === "takvim" || t === "gecikme") setTab(t);
      else setTab("wip");
    };
    if (typeof window !== "undefined") {
      apply(new URLSearchParams(window.location.search).get("tab"));
      const handler = (e: Event) => apply((e as CustomEvent<string>).detail);
      window.addEventListener("exm:tab", handler);
      load();
      return () => window.removeEventListener("exm:tab", handler);
    }
    load();
  }, []);

  async function submitWip(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/production", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "wip",
        ...wipForm,
        completionPct: Number(wipForm.completionPct),
        producedQty: Number(wipForm.producedQty),
      }),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenWip(false);
      setToast({ type: "success", text: "Üretim ilerleme (WIP) kaydı işlendi ve EXIMERA CORE ile paylaşıldı." });
      load();
    } else {
      setToast({ type: res.status === 409 ? "warning" : "error", text: out.error || "Kayıt eklenemedi." });
    }
  }

  async function submitDelay(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/production", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "delay", ...delayForm }),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenDelay(false);
      setToast({
        type: "warning",
        text: `Kalıcı gecikme kaydı (+${out.delayDays} gün) oluşturuldu ve EXIMERA'ya bildirim gönderildi.`,
      });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Gecikme kaydedilemedi." });
    }
  }

  if (loading) return <LoadingPanel />;

  const lineMap = new Map(lines.map((l) => [l.id, l]));

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Üretim Planlama & WIP Takibi"
        subtitle="12 aşamalı üretim takibi, hat bazlı takvim ve silinemeyen tarihçeli gecikme yönetimi"
        actions={
          <>
            <AuthDownloadLink href="/api/manufacturer/reports/uretim" className={BTN_SECONDARY}>
              <Download className="h-3.5 w-3.5" />WIP CSV
            </AuthDownloadLink>
            <button type="button" onClick={() => setOpenDelay(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer">
              <AlertTriangle className="h-3.5 w-3.5" />Gecikme Bildir
            </button>
            <button type="button" onClick={() => setOpenWip(true)} className={BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />WIP Aşaması Güncelle
            </button>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          ["wip", "12 Aşamalı WIP Takibi", Activity],
          ["takvim", "Üretim Takvimi & Hat Planı", CalendarClock],
          ["gecikme", `Gecikme Tarihçesi (${delays.length})`, AlertTriangle],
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

      {tab === "wip" && (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-2">
            {orders.map((o) => {
              const curStageObj = PRODUCTION_STAGES.find((s) => s.nameTr === o.currentStage);
              const curOrder = curStageObj?.order ?? 1;
              return (
                <Card key={o.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#1F5EFF]">{o.poNumber}</span>
                        <StatusBadge status={o.status} size="xs" />
                      </div>
                      <h3 className="mt-1 text-sm font-bold text-[#0B1F3A]">{o.productName}</h3>
                      <p className="text-[11px] text-[#526071]">
                        {formatNumber(o.quantity)} {o.unit} · {o.productionStartDate} → {o.productionEndDate}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-xl font-extrabold tabular-nums text-[#0B1F3A]">%{o.progressPct}</div>
                      <div className="text-[10px] text-[#526071]">{o.currentStage}</div>
                    </div>
                  </div>

                  {/* 12-stage mini stepper bar */}
                  <div className="mt-4 grid grid-cols-12 gap-1">
                    {PRODUCTION_STAGES.map((st) => (
                      <div
                        key={st.code}
                        title={`${st.order}. ${st.nameTr}`}
                        className={`h-2 rounded-xs transition ${
                          st.order <= curOrder
                            ? o.status === "gecikmede"
                              ? "bg-red-500"
                              : o.progressPct === 100
                                ? "bg-[#00A86B]"
                                : "bg-[#1F5EFF]"
                            : "bg-slate-200"
                        }`}
                      />
                    ))}
                  </div>
                  <div className="mt-1 flex justify-between text-[9px] text-[#526071]">
                    <span>1. Onay</span>
                    <span>5. Üretim Baş.</span>
                    <span>9. %100</span>
                    <span>12. Denetime Hazır</span>
                  </div>

                  <div className="mt-3 flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                    {o.sampleRequired && !o.sampleApproved ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <Lock className="h-3.5 w-3.5" />Numune onayı olmadan seri üretim kilitli
                      </span>
                    ) : (
                      <span className="text-[#526071]">Hat: {o.lineId ? lineMap.get(o.lineId)?.lineCode ?? "—" : "—"}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setWipForm({
                          orderId: o.id,
                          stageCode: curStageObj?.code ?? "uretim_50",
                          completionPct: String(o.progressPct),
                          producedQty: String(Math.round((o.quantity * o.progressPct) / 100)),
                          note: "",
                          delayReason: "",
                        });
                        setOpenWip(true);
                      }}
                      className="font-semibold text-[#1F5EFF] hover:underline cursor-pointer"
                    >
                      Aşama Güncelle →
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card title="Son Üretim (WIP) Güncellemeleri" noPad>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
                  <tr>
                    <th className="px-5 py-3">Tarih</th>
                    <th className="px-4 py-3">EXM-PO</th>
                    <th className="px-4 py-3">Aşama</th>
                    <th className="px-4 py-3 text-right">İlerleme</th>
                    <th className="px-4 py-3 text-right">Üretilen / Kalan</th>
                    <th className="px-4 py-3">Not</th>
                    <th className="px-5 py-3">Güncelleyen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {updates.map((u) => (
                    <tr key={u.id}>
                      <td className="px-5 py-3 tabular-nums text-[#526071]">{formatDateTr(u.createdAt)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#0B1F3A]">{u.poNumber}</td>
                      <td className="px-4 py-3 font-semibold text-[#1F5EFF]">{u.stageNameTr}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">%{u.completionPct}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatNumber(u.producedQty)} / <span className="text-[#526071]">{formatNumber(u.remainingQty)} {u.unit}</span>
                      </td>
                      <td className="px-4 py-3 text-[#526071] max-w-xs">{u.note || "—"}</td>
                      <td className="px-5 py-3 text-[#526071]">{u.updatedBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === "takvim" && (
        <Card title="Sipariş & Hat Bazlı Üretim Takvimi" subtitle="Planlanan başlangıç, bitiş ve teslimat pencereleri">
          <div className="space-y-3">
            {orders.map((o) => (
              <div key={o.id} className="grid grid-cols-12 items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
                <div className="col-span-12 md:col-span-4">
                  <div className="font-mono font-bold text-[#0B1F3A]">{o.poNumber}</div>
                  <div className="text-[#526071] truncate">{o.productName}</div>
                  <div className="text-[10px] text-[#1F5EFF] font-semibold mt-0.5">
                    Hat: {o.lineId ? `${lineMap.get(o.lineId)?.lineCode} — ${lineMap.get(o.lineId)?.name}` : "Atanmadı"}
                  </div>
                </div>
                <div className="col-span-6 md:col-span-3 tabular-nums">
                  <div className="text-[10px] text-[#526071]">Planlanan Üretim</div>
                  <div className="font-semibold text-[#0B1F3A]">{o.productionStartDate} → {o.productionEndDate}</div>
                </div>
                <div className="col-span-6 md:col-span-2 tabular-nums">
                  <div className="text-[10px] text-[#526071]">Teslim Tarihi</div>
                  <div className="font-bold text-[#0B1F3A]">{o.confirmedDeliveryDate}</div>
                </div>
                <div className="col-span-12 md:col-span-3 flex items-center justify-end gap-2">
                  <StatusBadge status={o.status} size="xs" />
                  <span className="font-mono font-bold tabular-nums">%{o.progressPct}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "gecikme" && (
        <Card
          title="Üretim Gecikme Kayıtları (Kalıcı Tarihçe)"
          subtitle="Politika gereği gecikme kayıtları silinmez; alternatif üretim planı ve EXIMERA bildirim durumu saklanır."
          headerRight={
            <AuthDownloadLink href="/api/manufacturer/reports/gecikmeler" className={BTN_SECONDARY}>
              <Download className="h-3.5 w-3.5" />CSV
            </AuthDownloadLink>
          }
          noPad
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
                <tr>
                  <th className="px-5 py-3">EXM-PO</th>
                  <th className="px-4 py-3">Sapma</th>
                  <th className="px-4 py-3">Neden & Açıklama</th>
                  <th className="px-4 py-3">Alternatif Plan</th>
                  <th className="px-4 py-3">Bildirim</th>
                  <th className="px-5 py-3">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {delays.map((d) => (
                  <tr key={d.id}>
                    <td className="px-5 py-3.5">
                      <div className="font-mono font-bold text-[#0B1F3A]">{d.poNumber}</div>
                      <div className="text-[10px] text-[#526071]">{d.reportedBy}</div>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums">
                      <span className="rounded bg-red-100 px-2 py-0.5 font-bold text-red-700">+{d.delayDays} gün</span>
                      <div className="mt-1 text-[10px] text-[#526071]">{d.originalEndDate} → <strong>{d.estimatedNewEndDate}</strong></div>
                    </td>
                    <td className="px-4 py-3.5 max-w-xs">
                      <div className="font-semibold uppercase text-[10px] text-amber-700">{d.reasonCategory}</div>
                      <div className="text-[#172033]">{d.reasonDetail}</div>
                    </td>
                    <td className="px-4 py-3.5 max-w-xs text-[#526071]">{d.alternativePlan || "—"}</td>
                    <td className="px-4 py-3.5 text-[11px] font-semibold text-[#00A86B]">
                      {d.notifiedEximera ? "EXIMERA'ya iletildi" : "Bekliyor"}
                    </td>
                    <td className="px-5 py-3.5"><StatusBadge status={d.status} size="xs" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={openWip} onClose={() => setOpenWip(false)} title="Üretim Aşaması (WIP) Güncelle" subtitle="Numune onayı olmayan siparişlerde 5. aşama ve sonrası (seri üretim) otomatik engellenir.">
        <form onSubmit={submitWip} className="space-y-3.5">
          <div>
            <label className={LABEL_CLS}>Sipariş (EXM-PO) *</label>
            <select required className={INPUT_CLS} value={wipForm.orderId} onChange={(e) => setWipForm({ ...wipForm, orderId: e.target.value })}>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.poNumber} — {o.productName} {o.sampleRequired && !o.sampleApproved ? "🔒 (Numune Onaysız)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Üretim Aşaması (12 Standart Aşama) *</label>
            <select
              className={INPUT_CLS}
              value={wipForm.stageCode}
              onChange={(e) => {
                const st = PRODUCTION_STAGES.find((x) => x.code === e.target.value);
                setWipForm({ ...wipForm, stageCode: e.target.value, completionPct: String(st?.defaultPct ?? wipForm.completionPct) });
              }}
            >
              {PRODUCTION_STAGES.map((st) => (
                <option key={st.code} value={st.code}>{st.order}. {st.nameTr} (Varsayılan %{st.defaultPct})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={LABEL_CLS}>Tamamlanma (%) *</label><input type="number" min={0} max={100} required className={INPUT_CLS} value={wipForm.completionPct} onChange={(e) => setWipForm({ ...wipForm, completionPct: e.target.value })} /></div>
            <div><label className={LABEL_CLS}>Üretilen Miktar</label><input type="number" min={0} step="0.1" required className={INPUT_CLS} value={wipForm.producedQty} onChange={(e) => setWipForm({ ...wipForm, producedQty: e.target.value })} /></div>
          </div>
          <div><label className={LABEL_CLS}>Açıklama / Vardiya Notu</label><textarea rows={2} className={INPUT_CLS} value={wipForm.note} onChange={(e) => setWipForm({ ...wipForm, note: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenWip(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>WIP Kaydet</button>
          </div>
        </form>
      </Modal>

      <Modal open={openDelay} onClose={() => setOpenDelay(false)} title="Üretim Gecikmesi Bildir (Kalıcı Kayıt)" subtitle="Gecikme kaydı EXIMERA'ya otomatik bildirim gönderir ve silinemez.">
        <form onSubmit={submitDelay} className="space-y-3.5">
          <div>
            <label className={LABEL_CLS}>Etkilenen Sipariş *</label>
            <select required className={INPUT_CLS} value={delayForm.orderId} onChange={(e) => setDelayForm({ ...delayForm, orderId: e.target.value })}>
              {orders.map((o) => <option key={o.id} value={o.id}>{o.poNumber} (Mevcut Bitiş: {o.productionEndDate})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={LABEL_CLS}>Tahmini Yeni Bitiş Tarihi *</label><input type="date" required className={INPUT_CLS} value={delayForm.estimatedNewEndDate} onChange={(e) => setDelayForm({ ...delayForm, estimatedNewEndDate: e.target.value })} /></div>
            <div>
              <label className={LABEL_CLS}>Gecikme Kategorisi</label>
              <select className={INPUT_CLS} value={delayForm.reasonCategory} onChange={(e) => setDelayForm({ ...delayForm, reasonCategory: e.target.value })}>
                <option value="hammadde">Hammadde Tedariki</option>
                <option value="makine_arizasi">Makine / Hat Arızası</option>
                <option value="kalite_revizyon">Kalite / NCR Revizyonu</option>
                <option value="enerji">Enerji Kesintisi</option>
                <option value="isgucu">İşgücü / Vardiya</option>
                <option value="diger">Diğer</option>
              </select>
            </div>
          </div>
          <div><label className={LABEL_CLS}>Gecikme Nedeni Detayı *</label><textarea rows={2} required className={INPUT_CLS} value={delayForm.reasonDetail} onChange={(e) => setDelayForm({ ...delayForm, reasonDetail: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Alternatif Üretim / Telafi Planı</label><textarea rows={2} className={INPUT_CLS} value={delayForm.alternativePlan} onChange={(e) => setDelayForm({ ...delayForm, alternativePlan: e.target.value })} placeholder="Ek vardiya, paralel hat tahsisi vb..." /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenDelay(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Kaydet & EXIMERA&apos;ya Bildir</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
