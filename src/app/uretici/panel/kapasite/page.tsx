"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Edit3, Gauge, Sliders } from "lucide-react";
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
import { formatDateTr, formatNumber } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

interface LineItem {
  id: string;
  factoryId: string;
  lineCode: string;
  name: string;
  productGroup: string;
  monthlyCapacity: number;
  allocatedCapacity: number;
  unit: string;
  shifts: number;
  status: string;
}

interface CapHist {
  id: string;
  lineId: string | null;
  previousMonthlyCapacity: number;
  newMonthlyCapacity: number;
  previousAllocated: number;
  newAllocated: number;
  reason: string;
  changedBy: string;
  createdAt: string;
}

export default function KapasitePage() {
  const [lines, setLines] = useState<LineItem[]>([]);
  const [history, setHistory] = useState<CapHist[]>([]);
  const [summary, setSummary] = useState({ totalMonthlyCapacity: 0, totalAllocatedCapacity: 0, availableCapacity: 0, utilizationPct: 0 });
  const [loading, setLoading] = useState(true);
  const [simLineId, setSimLineId] = useState("");
  const [simQty, setSimQty] = useState("240");
  const [editLine, setEditLine] = useState<LineItem | null>(null);
  const [editForm, setEditForm] = useState({ monthlyCapacity: "", allocatedCapacity: "", shifts: "2", status: "calisiyor", reason: "" });
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/factories");
    if (res.ok) {
      const d = await res.json();
      setLines(d.lines || []);
      setHistory(d.history || []);
      setSummary(d.summary || summary);
      if (d.lines?.[0] && !simLineId) setSimLineId(d.lines[0].id);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveCapacity(e: React.FormEvent) {
    e.preventDefault();
    if (!editLine) return;
    const res = await authFetch("/api/manufacturer/factories", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lineId: editLine.id,
        monthlyCapacity: Number(editForm.monthlyCapacity),
        allocatedCapacity: Number(editForm.allocatedCapacity),
        shifts: Number(editForm.shifts),
        status: editForm.status,
        reason: editForm.reason,
      }),
    });
    const out = await res.json();
    if (res.ok) {
      setEditLine(null);
      setToast({ type: "success", text: "Kapasite güncellendi ve değişiklik tarihçeye işlendi." });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Kapasite güncellenemedi." });
    }
  }

  if (loading) return <LoadingPanel />;

  const simLine = lines.find((l) => l.id === simLineId);
  const addQty = Math.max(0, Number(simQty) || 0);
  const projectedAlloc = simLine ? simLine.allocatedCapacity + addQty : 0;
  const projectedPct = simLine && simLine.monthlyCapacity > 0 ? Math.round((projectedAlloc / simLine.monthlyCapacity) * 1000) / 10 : 0;
  const overflowQty = simLine ? Math.max(0, projectedAlloc - simLine.monthlyCapacity) : 0;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Üretim Kapasitem & What-If Planlama"
        subtitle="Toplam kurulu kapasite, aktif sipariş yükü, yeni RFQ etkisi simülasyonu ve tarihçeli kapasite yönetimi"
        actions={
          <AuthDownloadLink href="/api/manufacturer/reports/kapasite" className={BTN_SECONDARY}>
            <Download className="h-3.5 w-3.5" />
            Kapasite Raporu (CSV)
          </AuthDownloadLink>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3.5 md:grid-cols-4">
        <KpiCard label="Toplam Aylık Kapasite" value={`${formatNumber(summary.totalMonthlyCapacity)} Ton`} subtext={`Yıllık: ${formatNumber(summary.totalMonthlyCapacity * 12)} Ton`} icon={<Gauge className="h-4 w-4" />} tone="navy" />
        <KpiCard label="Mevcut Sipariş Yükü" value={`${formatNumber(summary.totalAllocatedCapacity)} Ton`} subtext="Aktif tahsisler" tone="blue" />
        <KpiCard label="Kullanılabilir Kapasite" value={`${formatNumber(summary.availableCapacity)} Ton`} subtext="Yeni siparişler için boş" tone="green" />
        <KpiCard label="Ortalama Doluluk" value={`%${summary.utilizationPct}`} subtext={summary.utilizationPct >= 85 ? "Yüksek yoğunluk uyarısı" : "Güvenli bant"} tone={summary.utilizationPct >= 85 ? "amber" : "green"} />
      </div>

      {/* What-If Capacity Simulator */}
      <Card
        className="mb-5"
        title="What-If Yeni Sipariş / RFQ Kapasite Etki Simülatörü"
        subtitle="Yeni bir sipariş miktarının seçili üretim hattındaki doluluk oranına etkisini ve olası kapasite aşımını önceden görün"
        headerRight={<Sliders className="h-4 w-4 text-[#1F5EFF]" />}
      >
        <div className="grid gap-4 md:grid-cols-12 items-end">
          <div className="md:col-span-5">
            <label className={LABEL_CLS}>Üretim Hattı</label>
            <select className={INPUT_CLS} value={simLineId} onChange={(e) => setSimLineId(e.target.value)}>
              {lines.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lineCode} — {l.name} (Boş: {formatNumber(Math.max(0, l.monthlyCapacity - l.allocatedCapacity))} {l.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className={LABEL_CLS}>Simüle Edilen Yeni Sipariş ({simLine?.unit ?? "Ton"})</label>
            <input type="number" min={0} className={INPUT_CLS} value={simQty} onChange={(e) => setSimQty(e.target.value)} />
          </div>
          <div className="md:col-span-4">
            {simLine && (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  overflowQty > 0
                    ? "border-red-300 bg-red-50 text-red-800"
                    : projectedPct >= 85
                      ? "border-amber-300 bg-amber-50 text-amber-900"
                      : "border-[#00A86B]/30 bg-[#E6F7F0] text-[#006640]"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  {overflowQty > 0 ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  Öngörülen Doluluk: %{projectedPct}
                </div>
                <div className="mt-1 text-[11px]">
                  {overflowQty > 0
                    ? `Kapasite aşımı: +${formatNumber(overflowQty)} ${simLine.unit}! Çakışmayı önlemek için ek vardiya veya alternatif hat planlayın.`
                    : `Sipariş sonrası kalan boş kapasite: ${formatNumber(simLine.monthlyCapacity - projectedAlloc)} ${simLine.unit}.`}
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Lines with live utilization bars */}
      <Card className="mb-5" title="Üretim Hatları Doluluk Tablosu">
        <div className="space-y-4">
          {lines.map((l) => {
            const pct = l.monthlyCapacity > 0 ? Math.round((l.allocatedCapacity / l.monthlyCapacity) * 100) : 0;
            const avail = Math.max(0, l.monthlyCapacity - l.allocatedCapacity);
            return (
              <div key={l.id} className="rounded-xl border border-slate-100 bg-[#F5F7FA]/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#1F5EFF]">{l.lineCode}</span>
                      <span className="text-sm font-bold text-[#0B1F3A]">{l.name}</span>
                      <StatusBadge status={l.status} size="xs" />
                    </div>
                    <div className="text-xs text-[#526071] mt-0.5">{l.productGroup} · {l.shifts} Vardiya</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditLine(l);
                      setEditForm({
                        monthlyCapacity: String(l.monthlyCapacity),
                        allocatedCapacity: String(l.allocatedCapacity),
                        shifts: String(l.shifts),
                        status: l.status,
                        reason: "",
                      });
                    }}
                    className={BTN_SECONDARY}
                  >
                    <Edit3 className="h-3.5 w-3.5" />Kapasite Güncelle
                  </button>
                </div>
                <div className="mt-3 h-3 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      pct >= 90 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-[#1F5EFF]"
                    }`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap justify-between text-xs text-[#526071] tabular-nums">
                  <span>Yük: <strong className="text-[#0B1F3A]">{formatNumber(l.allocatedCapacity)} / {formatNumber(l.monthlyCapacity)} {l.unit}</strong></span>
                  <span>Boş: <strong className="text-[#00A86B]">{formatNumber(avail)} {l.unit}</strong> · Doluluk: <strong className={pct >= 85 ? "text-red-600" : "text-[#0B1F3A]"}>%{pct}</strong></span>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="Kapasite Değişiklik Tarihçesi" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
              <tr>
                <th className="px-5 py-3">Tarih</th>
                <th className="px-4 py-3">Önceki → Yeni Kapasite</th>
                <th className="px-4 py-3">Önceki → Yeni Tahsis</th>
                <th className="px-4 py-3">Değişiklik Nedeni</th>
                <th className="px-5 py-3">Güncelleyen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="px-5 py-3 tabular-nums text-[#526071]">{formatDateTr(h.createdAt)}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{formatNumber(h.previousMonthlyCapacity)} → <strong>{formatNumber(h.newMonthlyCapacity)}</strong></td>
                  <td className="px-4 py-3 font-mono tabular-nums">{formatNumber(h.previousAllocated)} → <strong>{formatNumber(h.newAllocated)}</strong></td>
                  <td className="px-4 py-3 text-[#0B1F3A]">{h.reason}</td>
                  <td className="px-5 py-3 text-[#526071]">{h.changedBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={Boolean(editLine)} onClose={() => setEditLine(null)} title={`Kapasite Güncelle: ${editLine?.lineCode ?? ""}`}>
        <form onSubmit={saveCapacity} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={LABEL_CLS}>Aylık Kapasite ({editLine?.unit})</label><input type="number" required className={INPUT_CLS} value={editForm.monthlyCapacity} onChange={(e) => setEditForm({ ...editForm, monthlyCapacity: e.target.value })} /></div>
            <div><label className={LABEL_CLS}>Tahsis Edilen Yük</label><input type="number" required className={INPUT_CLS} value={editForm.allocatedCapacity} onChange={(e) => setEditForm({ ...editForm, allocatedCapacity: e.target.value })} /></div>
            <div><label className={LABEL_CLS}>Vardiya</label><input type="number" min={1} max={4} className={INPUT_CLS} value={editForm.shifts} onChange={(e) => setEditForm({ ...editForm, shifts: e.target.value })} /></div>
            <div>
              <label className={LABEL_CLS}>Durum</label>
              <select className={INPUT_CLS} value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                <option value="calisiyor">Çalışıyor</option>
                <option value="bakimda">Bakımda</option>
                <option value="bosta">Boşta</option>
              </select>
            </div>
          </div>
          <div><label className={LABEL_CLS}>Değişiklik Nedeni (Tarihçe için zorunlu) *</label><input required className={INPUT_CLS} value={editForm.reason} onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })} placeholder="Örn. Ek hafta sonu vardiyası planlandı" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditLine(null)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Güncelle & Kaydet</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
