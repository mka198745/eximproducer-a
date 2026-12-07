"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, Download, Globe2, Send, ShieldCheck } from "lucide-react";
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
import { formatCurrency, formatNumber } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

interface RfqItem {
  id: string;
  rfqCode: string;
  productName: string;
  categoryNameTr: string;
  technicalSpec: string;
  hsCode: string;
  quantity: number;
  unit: string;
  destinationCountry: string;
  destinationPort: string;
  requestedIncoterm: string;
  targetDeliveryDate: string;
  packagingRequirement: string;
  qualityRequirement: string;
  certificateRequirements: string[];
  quoteDeadline: string;
  attachmentNotes: string;
  status: string;
  daysToDeadline: number | null;
  myQuote: { id: string; quoteNo: string; currentVersion: number; totalAmount: number; currency: string; status: string } | null;
}

export default function RfqPage() {
  const [rfqs, setRfqs] = useState<RfqItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [quoteTarget, setQuoteTarget] = useState<RfqItem | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [form, setForm] = useState({
    currency: "USD",
    unitPrice: "960",
    exwPrice: "925",
    fcaPrice: "942",
    fobPrice: "960",
    moq: "24",
    leadTimeDays: "20",
    sampleCost: "0",
    packagingCost: "1800",
    paymentTerms: "%30 Sipariş Onayı, %50 AQL Kalite Onayı, %20 Yükleme & Evrak",
    validUntil: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
    technicalExceptions: "",
    notes: "",
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/rfq");
    if (res.ok) {
      const d = await res.json();
      setRfqs(d.rfqs || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function submitQuote(e: React.FormEvent) {
    e.preventDefault();
    if (!quoteTarget) return;
    const res = await authFetch("/api/manufacturer/quotes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rfqId: quoteTarget.id,
        ...form,
        unitPrice: Number(form.unitPrice),
        exwPrice: form.exwPrice ? Number(form.exwPrice) : null,
        fcaPrice: form.fcaPrice ? Number(form.fcaPrice) : null,
        fobPrice: form.fobPrice ? Number(form.fobPrice) : null,
        moq: Number(form.moq),
        leadTimeDays: Number(form.leadTimeDays),
        sampleCost: Number(form.sampleCost || 0),
        packagingCost: Number(form.packagingCost || 0),
      }),
    });
    const out = await res.json();
    if (res.ok) {
      setQuoteTarget(null);
      setToast({
        type: "success",
        text: `Teklifiniz (${out.quoteNo} v1) EXIMERA CORE sistemine güvenli API ile iletildi.`,
      });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Teklif gönderilemedi." });
    }
  }

  if (loading) return <LoadingPanel />;

  const computedTotal = quoteTarget
    ? (Number(form.unitPrice) || 0) * quoteTarget.quantity + (Number(form.packagingCost) || 0)
    : 0;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Atanmış RFQ Talepleri"
        subtitle="Yalnızca EXIMERA tarafından onaylanıp firmanıza özel atanan kapalı devre fiyat teklifi talepleri"
        actions={
          <>
            <AuthDownloadLink href="/api/manufacturer/reports/rfq" className={BTN_SECONDARY}>
              <Download className="h-3.5 w-3.5" />CSV Rapor
            </AuthDownloadLink>
            <Link href="/uretici/panel/teklifler" className={BTN_PRIMARY}>
              Tekliflerime Git
            </Link>
          </>
        }
      />

      <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-[#00A86B]/25 bg-[#E6F7F0]/60 px-4 py-2.5 text-xs text-[#0B1F3A]">
        <ShieldCheck className="h-4 w-4 text-[#00A86B] shrink-0" />
        <span>
          <strong>Kapalı Devre Anonimleştirme Aktif:</strong> EXIMERA pazaryeri değildir; açık talep havuzu ve nihai alıcı kimliği bulunmaz. Tüm teklifler doğrudan <strong>EXIMERA SUPPLY CHAIN A.Ş.</strong>&apos;ye sunulur.
        </span>
      </div>

      <div className="space-y-4">
        {rfqs.map((r) => (
          <Card key={r.id}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-extrabold text-[#1F5EFF]">{r.rfqCode}</span>
                  <StatusBadge status={r.status} size="xs" />
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-[#0B1F3A]">
                    {r.requestedIncoterm}
                  </span>
                  {r.hsCode && <span className="font-mono text-[11px] text-[#526071]">HS {r.hsCode}</span>}
                </div>
                <h3 className="mt-1.5 text-base font-bold text-[#0B1F3A]">{r.productName}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#526071]">{r.technicalSpec}</p>
              </div>

              <div className="text-right shrink-0">
                <div className="text-lg font-extrabold tabular-nums text-[#0B1F3A]">
                  {formatNumber(r.quantity)} {r.unit}
                </div>
                <div className="mt-1 flex items-center justify-end gap-1 text-xs text-[#526071]">
                  <Globe2 className="h-3.5 w-3.5" />
                  {r.destinationCountry} · {r.destinationPort}
                </div>
                <div
                  className={`mt-1 flex items-center justify-end gap-1 text-[11px] font-semibold ${
                    r.daysToDeadline !== null && r.daysToDeadline <= 5 && r.status === "bekliyor"
                      ? "text-red-600"
                      : "text-[#526071]"
                  }`}
                >
                  <Calendar className="h-3 w-3" />
                  Son Teklif: {r.quoteDeadline}
                  {r.daysToDeadline !== null && r.status !== "kabul_edildi"
                    ? ` (${r.daysToDeadline >= 0 ? `${r.daysToDeadline} gün` : "süre doldu"})`
                    : ""}
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-3 rounded-xl bg-[#F5F7FA] p-3.5 text-xs sm:grid-cols-3">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#526071]">Hedef Teslim</div>
                <div className="mt-0.5 font-semibold text-[#0B1F3A]">{r.targetDeliveryDate}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#526071]">Ambalaj Şartı</div>
                <div className="mt-0.5 text-[#172033]">{r.packagingRequirement || "Standart ihracat"}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#526071]">Kalite & Sertifika</div>
                <div className="mt-0.5 text-[#172033]">
                  {r.qualityRequirement} {(r.certificateRequirements || []).length > 0 ? `(${r.certificateRequirements.join(", ")})` : ""}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <span className="text-[11px] text-[#526071]">{r.attachmentNotes || "Ek teknik dosya yok."}</span>
              {r.myQuote ? (
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-[#526071]">
                    Teklifiniz: <strong className="font-mono text-[#0B1F3A]">{r.myQuote.quoteNo} (v{r.myQuote.currentVersion})</strong> ·{" "}
                    <strong className="tabular-nums text-[#0B1F3A]">{formatCurrency(r.myQuote.totalAmount, r.myQuote.currency)}</strong>
                  </span>
                  <Link href="/uretici/panel/teklifler" className={BTN_SECONDARY}>
                    Revize Et / İncele
                  </Link>
                </div>
              ) : (
                <button type="button" onClick={() => setQuoteTarget(r)} className={BTN_PRIMARY}>
                  <Send className="h-3.5 w-3.5" />Teklif Hazırla & Gönder
                </button>
              )}
            </div>
          </Card>
        ))}
      </div>

      <Modal
        open={Boolean(quoteTarget)}
        onClose={() => setQuoteTarget(null)}
        wide
        title={`EXIMERA'ya Teklif Hazırla — ${quoteTarget?.rfqCode ?? ""}`}
        subtitle={`${quoteTarget?.productName ?? ""} · ${quoteTarget?.quantity ?? 0} ${quoteTarget?.unit ?? ""} (${quoteTarget?.requestedIncoterm ?? ""})`}
      >
        <form onSubmit={submitQuote} className="grid gap-3.5 sm:grid-cols-3">
          <div>
            <label className={LABEL_CLS}>Para Birimi</label>
            <select className={INPUT_CLS} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="TRY">TRY (₺)</option>
            </select>
          </div>
          <div><label className={LABEL_CLS}>Ana Birim Fiyat *</label><input type="number" step="0.01" required className={INPUT_CLS} value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>MOQ ({quoteTarget?.unit}) *</label><input type="number" required className={INPUT_CLS} value={form.moq} onChange={(e) => setForm({ ...form, moq: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>EXW Birim Fiyat</label><input type="number" step="0.01" className={INPUT_CLS} value={form.exwPrice} onChange={(e) => setForm({ ...form, exwPrice: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>FCA Birim Fiyat</label><input type="number" step="0.01" className={INPUT_CLS} value={form.fcaPrice} onChange={(e) => setForm({ ...form, fcaPrice: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>FOB Birim Fiyat</label><input type="number" step="0.01" className={INPUT_CLS} value={form.fobPrice} onChange={(e) => setForm({ ...form, fobPrice: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Üretim Süresi (Gün) *</label><input type="number" required className={INPUT_CLS} value={form.leadTimeDays} onChange={(e) => setForm({ ...form, leadTimeDays: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Numune Maliyeti</label><input type="number" step="0.01" className={INPUT_CLS} value={form.sampleCost} onChange={(e) => setForm({ ...form, sampleCost: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Ambalaj Maliyeti</label><input type="number" step="0.01" className={INPUT_CLS} value={form.packagingCost} onChange={(e) => setForm({ ...form, packagingCost: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Ödeme Koşulları *</label><input required className={INPUT_CLS} value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Geçerlilik Tarihi *</label><input type="date" required className={INPUT_CLS} value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} /></div>
          <div className="sm:col-span-3"><label className={LABEL_CLS}>Teknik İstisnalar</label><input className={INPUT_CLS} value={form.technicalExceptions} onChange={(e) => setForm({ ...form, technicalExceptions: e.target.value })} placeholder="Varsa tolerans/ambalaj istisnası..." /></div>
          <div className="sm:col-span-3"><label className={LABEL_CLS}>Özel Açıklamalar</label><textarea rows={2} className={INPUT_CLS} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>

          <div className="sm:col-span-3 flex items-center justify-between rounded-xl bg-[#0B1F3A] px-4 py-3 text-white">
            <span className="text-xs text-[#BFC5CE]">Hesaplanan Toplam Teklif Tutarı ({quoteTarget?.quantity} {quoteTarget?.unit} + ambalaj):</span>
            <span className="text-base font-extrabold tabular-nums">{formatCurrency(computedTotal, form.currency)}</span>
          </div>

          <div className="sm:col-span-3 flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setQuoteTarget(null)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}><Send className="h-3.5 w-3.5" />Yetkili Onayıyla Gönder</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
