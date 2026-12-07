"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Download, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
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
import { formatNumber } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

interface QcItem {
  id: string;
  poNumber: string;
  inspectionNo: string;
  inspectionType: string;
  inspectionDate: string;
  inspectorName: string;
  lotNumber: string;
  checkedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  unit: string;
  testResults: string;
  result: string;
}

interface NcrItem {
  id: string;
  poNumber: string;
  ncrNumber: string;
  productName: string;
  lotNumber: string;
  severity: string;
  defectCategory: string;
  description: string;
  rootCause: string;
  correctiveAction: string;
  preventiveAction: string;
  ownerName: string;
  dueDate: string;
  status: string;
  closedBy: string | null;
}

const QC_TYPE_LABELS: Record<string, string> = {
  hammadde_giris: "Hammadde Giriş",
  uretim_ici: "Üretim İçi (IPQC)",
  nihai_urun: "Nihai Ürün (FQC)",
  paketleme: "Paketleme Kontrolü",
  numune_test: "Numune Testi",
  laboratuvar: "Laboratuvar Testi",
  uygunluk: "Ürün Uygunluk",
};

export default function KalitePage() {
  const [inspections, setInspections] = useState<QcItem[]>([]);
  const [ncrs, setNcrs] = useState<NcrItem[]>([]);
  const [orders, setOrders] = useState<{ id: string; poNumber: string; productName: string }[]>([]);
  const [summary, setSummary] = useState<{ totalInspections: number; passRatePct: number | null; openNcrs: number; closedNcrs: number }>({
    totalInspections: 0,
    passRatePct: null,
    openNcrs: 0,
    closedNcrs: 0,
  });
  const [loading, setLoading] = useState(true);
  const [openQc, setOpenQc] = useState(false);
  const [openNcr, setOpenNcr] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [qcForm, setQcForm] = useState({
    orderId: "",
    inspectionType: "uretim_ici",
    inspectionDate: new Date().toISOString().slice(0, 10),
    lotNumber: "",
    checkedQty: "25",
    acceptedQty: "25",
    rejectedQty: "0",
    criteriaSummary: "",
    testResults: "",
    result: "kabul",
  });

  const [ncrForm, setNcrForm] = useState({
    orderId: "",
    lotNumber: "",
    severity: "orta",
    defectCategory: "Kaplama Kalınlığı Sapması",
    description: "",
    rootCause: "",
    correctiveAction: "",
    preventiveAction: "",
    ownerName: "Kalite Güvence Ekibi",
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/quality");
    if (res.ok) {
      const d = await res.json();
      setInspections(d.inspections || []);
      setNcrs(d.ncrs || []);
      setOrders(d.orders || []);
      setSummary(d.summary || summary);
      if (d.orders?.[0]) {
        setQcForm((p) => (p.orderId ? p : { ...p, orderId: d.orders[0].id }));
        setNcrForm((p) => (p.orderId ? p : { ...p, orderId: d.orders[0].id }));
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitQc(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/quality", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "inspection", ...qcForm }),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenQc(false);
      setToast({ type: "success", text: `İç kalite kontrol kaydı (${out.inspectionNo}) eklendi.` });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Kayıt eklenemedi." });
    }
  }

  async function submitNcr(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/quality", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "ncr", ...ncrForm }),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenNcr(false);
      setToast({ type: "success", text: `Uygunsuzluk raporu (${out.ncrNumber}) açıldı.` });
      load();
    } else {
      setToast({ type: "error", text: out.error || "NCR açılamadı." });
    }
  }

  async function updateNcrStatus(id: string, status: string) {
    const res = await authFetch("/api/manufacturer/quality", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    const out = await res.json();
    if (res.ok) {
      setToast({ type: "success", text: status === "kapandi" ? "NCR yetkili onayıyla kapatıldı." : "NCR durumu güncellendi." });
      load();
    } else {
      setToast({ type: "error", text: out.error || "İşlem reddedildi." });
    }
  }

  if (loading) return <LoadingPanel />;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Üretici İç Kalite Yönetimi & NCR"
        subtitle="Yalnızca üreticinin kendi iç kalite kontrolleri ve CAPA takibi (3. parti gözetim firması denetimleri ayrı Inspection Portalı kapsamındadır)"
        actions={
          <>
            <AuthDownloadLink href="/api/manufacturer/reports/kalite" className={BTN_SECONDARY}>
              <Download className="h-3.5 w-3.5" />Kalite CSV
            </AuthDownloadLink>
            <button type="button" onClick={() => setOpenNcr(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer">
              <ShieldAlert className="h-3.5 w-3.5" />Yeni NCR Aç
            </button>
            <button type="button" onClick={() => setOpenQc(true)} className={BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />Kalite Kontrol Kaydı
            </button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3.5 md:grid-cols-4">
        <KpiCard label="Toplam Kontrol" value={summary.totalInspections} icon={<ShieldCheck className="h-4 w-4" />} tone="blue" />
        <KpiCard label="Genel Kabul Oranı" value={summary.passRatePct !== null ? `%${summary.passRatePct}` : "—"} subtext="Miktar bazlı AQL" tone="green" />
        <KpiCard label="Açık NCR" value={summary.openNcrs} icon={<ShieldAlert className="h-4 w-4" />} tone={summary.openNcrs > 0 ? "red" : "green"} />
        <KpiCard label="Kapanan NCR" value={summary.closedNcrs} icon={<CheckCircle2 className="h-4 w-4" />} tone="slate" />
      </div>

      <Card className="mb-5" title="Uygunsuzluk (NCR) & Düzeltici/Önleyici Faaliyet (CAPA) Kayıtları" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
              <tr>
                <th className="px-5 py-3">NCR / Sipariş / Lot</th>
                <th className="px-4 py-3">Kategori & Açıklama</th>
                <th className="px-4 py-3">Kök Neden & CAPA</th>
                <th className="px-4 py-3">Sorumlu / Termin</th>
                <th className="px-4 py-3">Durum</th>
                <th className="px-5 py-3 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ncrs.map((n) => (
                <tr key={n.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="font-mono font-bold text-[#0B1F3A]">{n.ncrNumber}</div>
                    <div className="font-mono text-[11px] text-[#1F5EFF]">{n.poNumber}</div>
                    <div className="text-[10px] text-[#526071]">{n.lotNumber}</div>
                  </td>
                  <td className="px-4 py-3.5 max-w-xs">
                    <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase mb-1 ${n.severity === "kritik" || n.severity === "yuksek" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                      {n.severity} · {n.defectCategory}
                    </span>
                    <div className="text-[#0B1F3A]">{n.description}</div>
                  </td>
                  <td className="px-4 py-3.5 max-w-xs text-[11px] text-[#526071] space-y-1">
                    {n.rootCause && <div><strong className="text-[#0B1F3A]">Kök Neden:</strong> {n.rootCause}</div>}
                    {n.correctiveAction && <div><strong className="text-[#0B1F3A]">DF:</strong> {n.correctiveAction}</div>}
                    {n.preventiveAction && <div><strong className="text-[#0B1F3A]">ÖF:</strong> {n.preventiveAction}</div>}
                  </td>
                  <td className="px-4 py-3.5 text-[11px]">
                    <div className="font-semibold text-[#0B1F3A]">{n.ownerName}</div>
                    <div className="text-[#526071] tabular-nums">{n.dueDate}</div>
                  </td>
                  <td className="px-4 py-3.5"><StatusBadge status={n.status} size="xs" /></td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    {n.status !== "kapandi" ? (
                      <button
                        type="button"
                        onClick={() => updateNcrStatus(n.id, "kapandi")}
                        className="rounded-md bg-[#E6F7F0] px-2.5 py-1 text-[11px] font-semibold text-[#007A4D] hover:bg-[#00A86B] hover:text-white cursor-pointer"
                      >
                        Kapanışı Onayla
                      </button>
                    ) : (
                      <span className="text-[10px] text-[#526071]">{n.closedBy}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="İç Kalite Kontrol Kayıtları" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
              <tr>
                <th className="px-5 py-3">Kontrol No</th>
                <th className="px-4 py-3">EXM-PO / Lot</th>
                <th className="px-4 py-3">Tür & Tarih</th>
                <th className="px-4 py-3 text-right">Kontrol / Kabul / Red</th>
                <th className="px-4 py-3">Test Sonucu</th>
                <th className="px-5 py-3">Sonuç</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inspections.map((q) => (
                <tr key={q.id}>
                  <td className="px-5 py-3 font-mono font-bold text-[#0B1F3A]">{q.inspectionNo}</td>
                  <td className="px-4 py-3">
                    <div className="font-mono font-semibold text-[#1F5EFF]">{q.poNumber}</div>
                    <div className="text-[10px] text-[#526071]">{q.lotNumber} · {q.inspectorName}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#0B1F3A]">{QC_TYPE_LABELS[q.inspectionType] ?? q.inspectionType}</div>
                    <div className="text-[10px] text-[#526071] tabular-nums">{q.inspectionDate}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatNumber(q.checkedQty, 1)} / <span className="text-[#00A86B] font-bold">{formatNumber(q.acceptedQty, 1)}</span> / <span className={q.rejectedQty > 0 ? "text-red-600 font-bold" : "text-slate-400"}>{formatNumber(q.rejectedQty, 1)}</span> {q.unit}
                  </td>
                  <td className="px-4 py-3 text-[#526071] max-w-xs">{q.testResults || "—"}</td>
                  <td className="px-5 py-3"><StatusBadge status={q.result} size="xs" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={openQc} onClose={() => setOpenQc(false)} title="Yeni İç Kalite Kontrol Kaydı">
        <form onSubmit={submitQc} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={LABEL_CLS}>Sipariş *</label>
            <select required className={INPUT_CLS} value={qcForm.orderId} onChange={(e) => setQcForm({ ...qcForm, orderId: e.target.value })}>
              {orders.map((o) => <option key={o.id} value={o.id}>{o.poNumber} — {o.productName}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Kontrol Türü</label>
            <select className={INPUT_CLS} value={qcForm.inspectionType} onChange={(e) => setQcForm({ ...qcForm, inspectionType: e.target.value })}>
              {Object.entries(QC_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div><label className={LABEL_CLS}>Tarih *</label><input type="date" required className={INPUT_CLS} value={qcForm.inspectionDate} onChange={(e) => setQcForm({ ...qcForm, inspectionDate: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Parti / Lot No *</label><input required className={INPUT_CLS} value={qcForm.lotNumber} onChange={(e) => setQcForm({ ...qcForm, lotNumber: e.target.value })} placeholder="LOT-2025-..." /></div>
          <div>
            <label className={LABEL_CLS}>Sonuç</label>
            <select className={INPUT_CLS} value={qcForm.result} onChange={(e) => setQcForm({ ...qcForm, result: e.target.value })}>
              <option value="kabul">Kabul</option>
              <option value="sartli_kabul">Şartlı Kabul</option>
              <option value="red">Red</option>
            </select>
          </div>
          <div><label className={LABEL_CLS}>Kontrol Edilen Miktar</label><input type="number" step="0.1" required className={INPUT_CLS} value={qcForm.checkedQty} onChange={(e) => setQcForm({ ...qcForm, checkedQty: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Kabul Edilen / Red</label><div className="flex gap-2"><input type="number" step="0.1" className={INPUT_CLS} value={qcForm.acceptedQty} onChange={(e) => setQcForm({ ...qcForm, acceptedQty: e.target.value })} /><input type="number" step="0.1" className={INPUT_CLS} value={qcForm.rejectedQty} onChange={(e) => setQcForm({ ...qcForm, rejectedQty: e.target.value })} /></div></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Test Sonuçları & Ölçümler</label><textarea rows={2} className={INPUT_CLS} value={qcForm.testResults} onChange={(e) => setQcForm({ ...qcForm, testResults: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenQc(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Kaydet</button>
          </div>
        </form>
      </Modal>

      <Modal open={openNcr} onClose={() => setOpenNcr(false)} title="Yeni NCR (Uygunsuzluk) Raporu Aç">
        <form onSubmit={submitNcr} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={LABEL_CLS}>Sipariş *</label>
            <select required className={INPUT_CLS} value={ncrForm.orderId} onChange={(e) => setNcrForm({ ...ncrForm, orderId: e.target.value })}>
              {orders.map((o) => <option key={o.id} value={o.id}>{o.poNumber} — {o.productName}</option>)}
            </select>
          </div>
          <div><label className={LABEL_CLS}>Lot No *</label><input required className={INPUT_CLS} value={ncrForm.lotNumber} onChange={(e) => setNcrForm({ ...ncrForm, lotNumber: e.target.value })} /></div>
          <div>
            <label className={LABEL_CLS}>Önem Derecesi</label>
            <select className={INPUT_CLS} value={ncrForm.severity} onChange={(e) => setNcrForm({ ...ncrForm, severity: e.target.value })}>
              <option value="dusuk">Düşük</option>
              <option value="orta">Orta</option>
              <option value="yuksek">Yüksek</option>
              <option value="kritik">Kritik</option>
            </select>
          </div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Hata Kategorisi *</label><input required className={INPUT_CLS} value={ncrForm.defectCategory} onChange={(e) => setNcrForm({ ...ncrForm, defectCategory: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Uygunsuzluk Açıklaması *</label><textarea rows={2} required className={INPUT_CLS} value={ncrForm.description} onChange={(e) => setNcrForm({ ...ncrForm, description: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Kök Neden</label><input className={INPUT_CLS} value={ncrForm.rootCause} onChange={(e) => setNcrForm({ ...ncrForm, rootCause: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Düzeltici Faaliyet (DF)</label><input className={INPUT_CLS} value={ncrForm.correctiveAction} onChange={(e) => setNcrForm({ ...ncrForm, correctiveAction: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Sorumlu *</label><input required className={INPUT_CLS} value={ncrForm.ownerName} onChange={(e) => setNcrForm({ ...ncrForm, ownerName: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Termin *</label><input type="date" required className={INPUT_CLS} value={ncrForm.dueDate} onChange={(e) => setNcrForm({ ...ncrForm, dueDate: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenNcr(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>NCR Oluştur</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
