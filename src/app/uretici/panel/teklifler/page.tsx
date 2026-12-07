"use client";

import React, { useEffect, useState } from "react";
import { Download, History, RefreshCw } from "lucide-react";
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
import { formatCurrency } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

interface QuoteItem {
  id: string;
  rfqCode: string;
  quoteNo: string;
  currentVersion: number;
  currency: string;
  unitPrice: number;
  exwPrice: number | null;
  fcaPrice: number | null;
  fobPrice: number | null;
  totalAmount: number;
  moq: number;
  leadTimeDays: number;
  paymentTerms: string;
  validUntil: string;
  eximeraFeedback: string;
  status: string;
  submittedBy: string;
  versions: {
    id: string;
    versionNo: number;
    unitPrice: number;
    totalAmount: number;
    leadTimeDays: number;
    paymentTerms: string;
    changeReason: string;
    createdBy: string;
  }[];
}

export default function TekliflerPage() {
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [revTarget, setRevTarget] = useState<QuoteItem | null>(null);
  const [histTarget, setHistTarget] = useState<QuoteItem | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [revForm, setRevForm] = useState({
    unitPrice: "",
    fobPrice: "",
    leadTimeDays: "",
    paymentTerms: "",
    validUntil: "",
    changeReason: "",
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/quotes");
    if (res.ok) {
      const d = await res.json();
      setQuotes(d.quotes || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function submitRevision(e: React.FormEvent) {
    e.preventDefault();
    if (!revTarget) return;
    const res = await authFetch("/api/manufacturer/quotes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quoteId: revTarget.id,
        unitPrice: Number(revForm.unitPrice),
        fobPrice: revForm.fobPrice ? Number(revForm.fobPrice) : null,
        leadTimeDays: Number(revForm.leadTimeDays),
        paymentTerms: revForm.paymentTerms,
        validUntil: revForm.validUntil,
        changeReason: revForm.changeReason,
      }),
    });
    const out = await res.json();
    if (res.ok) {
      setRevTarget(null);
      setToast({ type: "success", text: `Revizyon v${out.versionNo} kaydedildi ve EXIMERA'ya iletildi.` });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Revizyon gönderilemedi." });
    }
  }

  if (loading) return <LoadingPanel />;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Tekliflerim"
        subtitle="Yalnızca firmanızın EXIMERA'ya sunduğu versiyonlu teklifler (diğer üreticilerin teklifleri kesinlikle görünmez)"
        actions={
          <AuthDownloadLink href="/api/manufacturer/reports/teklifler" className={BTN_SECONDARY}>
            <Download className="h-3.5 w-3.5" />CSV Dışa Aktar
          </AuthDownloadLink>
        }
      />

      <Card noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
              <tr>
                <th className="px-5 py-3">Teklif / RFQ</th>
                <th className="px-3 py-3 text-center">Ver.</th>
                <th className="px-4 py-3 text-right">Birim Fiyat</th>
                <th className="px-4 py-3 text-right">EXW / FCA / FOB</th>
                <th className="px-4 py-3 text-right">Toplam Tutar</th>
                <th className="px-3 py-3 text-center">Termin</th>
                <th className="px-4 py-3">Durum & Not</th>
                <th className="px-5 py-3 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {quotes.map((q) => (
                <tr key={q.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="font-mono font-bold text-[#0B1F3A]">{q.quoteNo}</div>
                    <div className="font-mono text-[11px] text-[#1F5EFF]">{q.rfqCode}</div>
                    <div className="text-[10px] text-[#526071]">Geçerlilik: {q.validUntil}</div>
                  </td>
                  <td className="px-3 py-3.5 text-center">
                    <button
                      type="button"
                      onClick={() => setHistTarget(q)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 font-mono text-[11px] hover:bg-slate-100 cursor-pointer"
                    >
                      <History className="h-3 w-3" />v{q.currentVersion}
                    </button>
                  </td>
                  <td className="px-4 py-3.5 text-right font-bold tabular-nums text-[#0B1F3A]">
                    {formatCurrency(q.unitPrice, q.currency)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-[11px] text-[#526071] tabular-nums">
                    {q.exwPrice ?? "—"} / {q.fcaPrice ?? "—"} / {q.fobPrice ?? "—"}
                  </td>
                  <td className="px-4 py-3.5 text-right font-extrabold tabular-nums text-[#0B1F3A]">
                    {formatCurrency(q.totalAmount, q.currency)}
                  </td>
                  <td className="px-3 py-3.5 text-center tabular-nums">{q.leadTimeDays} gün</td>
                  <td className="px-4 py-3.5 max-w-xs">
                    <StatusBadge status={q.status} size="xs" />
                    {q.eximeraFeedback && (
                      <div className="mt-1 rounded bg-amber-50 px-2 py-1 text-[10px] text-amber-900">
                        <strong>EXIMERA:</strong> {q.eximeraFeedback}
                      </div>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    {q.status !== "kabul_edildi" && q.status !== "iptal_edildi" && (
                      <button
                        type="button"
                        onClick={() => {
                          setRevTarget(q);
                          setRevForm({
                            unitPrice: String(q.unitPrice),
                            fobPrice: String(q.fobPrice ?? q.unitPrice),
                            leadTimeDays: String(q.leadTimeDays),
                            paymentTerms: q.paymentTerms,
                            validUntil: q.validUntil,
                            changeReason: "",
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-[#1F5EFF] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1749CC] cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />v{q.currentVersion + 1} Revize Et
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {quotes.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-[#526071]">
                    Henüz gönderilmiş teklif bulunmamaktadır.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={Boolean(revTarget)} onClose={() => setRevTarget(null)} title={`Teklif Revizyonu: ${revTarget?.quoteNo ?? ""} → v${(revTarget?.currentVersion ?? 0) + 1}`}>
        <form onSubmit={submitRevision} className="space-y-3.5">
          {revTarget?.eximeraFeedback && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <strong>EXIMERA Revizyon Talebi:</strong> {revTarget.eximeraFeedback}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><label className={LABEL_CLS}>Yeni Birim Fiyat ({revTarget?.currency}) *</label><input type="number" step="0.01" required className={INPUT_CLS} value={revForm.unitPrice} onChange={(e) => setRevForm({ ...revForm, unitPrice: e.target.value })} /></div>
            <div><label className={LABEL_CLS}>FOB Fiyat</label><input type="number" step="0.01" className={INPUT_CLS} value={revForm.fobPrice} onChange={(e) => setRevForm({ ...revForm, fobPrice: e.target.value })} /></div>
            <div><label className={LABEL_CLS}>Yeni Termin (Gün) *</label><input type="number" required className={INPUT_CLS} value={revForm.leadTimeDays} onChange={(e) => setRevForm({ ...revForm, leadTimeDays: e.target.value })} /></div>
            <div><label className={LABEL_CLS}>Geçerlilik Tarihi *</label><input type="date" required className={INPUT_CLS} value={revForm.validUntil} onChange={(e) => setRevForm({ ...revForm, validUntil: e.target.value })} /></div>
          </div>
          <div><label className={LABEL_CLS}>Ödeme Koşulları *</label><input required className={INPUT_CLS} value={revForm.paymentTerms} onChange={(e) => setRevForm({ ...revForm, paymentTerms: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Revizyon Açıklaması *</label><input required className={INPUT_CLS} value={revForm.changeReason} onChange={(e) => setRevForm({ ...revForm, changeReason: e.target.value })} placeholder="Örn. EXIMERA hedef fiyat revizyonu uygulandı" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRevTarget(null)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Yeni Versiyonu Gönder</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(histTarget)} onClose={() => setHistTarget(null)} title={`Teklif Versiyon Geçmişi: ${histTarget?.quoteNo ?? ""}`}>
        <div className="space-y-2.5 text-xs">
          {histTarget?.versions.map((v) => (
            <div key={v.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between font-bold text-[#0B1F3A]">
                <span>Versiyon v{v.versionNo}</span>
                <span className="tabular-nums">{formatCurrency(v.totalAmount, histTarget.currency)} ({formatCurrency(v.unitPrice, histTarget.currency)}/birim)</span>
              </div>
              <div className="mt-1 text-[#526071]">Termin: {v.leadTimeDays} gün · {v.paymentTerms}</div>
              <div className="mt-1 text-[#0B1F3A]">{v.changeReason}</div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
