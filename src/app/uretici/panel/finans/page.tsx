"use client";

import React, { useEffect, useState } from "react";
import { Download, Lock, Plus, Send, ShieldCheck, Wallet } from "lucide-react";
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
import { formatCurrency } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

interface Milestone {
  id: string;
  orderId: string;
  poNumber: string;
  milestoneOrder: number;
  titleTr: string;
  triggerCondition: string;
  percentage: number;
  amount: number;
  currency: string;
  dueDate: string | null;
  status: string;
  paymentReference: string;
  paidAt: string | null;
}

interface Invoice {
  id: string;
  poNumber: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  currency: string;
  paymentTerms: string;
  status: string;
  paymentReference: string;
  missingDocsNote: string;
  notes: string;
}

export default function FinansPage() {
  const [forbidden, setForbidden] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<{ id: string; poNumber: string; productName: string; currency: string }[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [requests, setRequests] = useState<{ id: string; poNumber: string; requestedAmount: number; currency: string; status: string; requestedBy: string; note: string }[]>([]);
  const [summary, setSummary] = useState({ totalContract: 0, totalInvoiced: 0, totalPaid: 0, totalPending: 0, earnedMilestones: 0 });
  const [notice, setNotice] = useState("");
  const [openInv, setOpenInv] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [invForm, setInvForm] = useState({
    orderId: "",
    invoiceNo: "",
    invoiceDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    amount: "",
    currency: "USD",
    notes: "",
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/finance");
    if (res.status === 403) {
      const d = await res.json();
      setForbidden(d.error || "Finans modülüne erişim yetkiniz bulunmamaktadır.");
      setLoading(false);
      return;
    }
    if (res.ok) {
      const d = await res.json();
      setOrders(d.orders || []);
      setMilestones(d.milestones || []);
      setInvoices(d.invoices || []);
      setRequests(d.paymentRequests || []);
      setSummary(d.summary || summary);
      setNotice(d.notice || "");
      if (d.orders?.[0] && !invForm.orderId) setInvForm((p) => ({ ...p, orderId: d.orders[0].id }));
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitInvoice(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "invoice", ...invForm, amount: Number(invForm.amount) }),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenInv(false);
      setInvForm((p) => ({ ...p, invoiceNo: "", amount: "", notes: "" }));
      setToast({ type: "success", text: "Fatura EXIMERA merkezine başarıyla iletildi." });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Fatura yüklenemedi." });
    }
  }

  async function requestPayment(invoiceId: string) {
    const res = await authFetch("/api/manufacturer/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "payment_request",
        invoiceId,
        note: "Portal üzerinden hakediş ödeme talebi oluşturuldu.",
      }),
    });
    const out = await res.json();
    if (res.ok) {
      setToast({ type: "success", text: "Ödeme talebi EXIMERA merkez onayına gönderildi." });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Talep oluşturulamadı." });
    }
  }

  if (loading) return <LoadingPanel />;

  if (forbidden) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <Lock className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold text-[#0B1F3A]">Erişim Engellendi (HTTP 403 · RBAC)</h1>
        <p className="mt-2 text-sm text-[#526071]">{forbidden}</p>
        <p className="mt-3 rounded-lg bg-slate-100 p-3 text-xs text-[#526071]">
          Güvenlik politikası gereği bu yetkisiz erişim denemesi <code className="font-mono">audit_logs</code> tablosuna kaydedilmiştir.
        </p>
      </div>
    );
  }

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Finans, Faturalar & Hakediş"
        subtitle="Yalnızca EXIMERA SUPPLY CHAIN A.Ş. ile ticari ilişkinize ait dinamik hakediş ve ödeme kayıtları"
        actions={
          <>
            <AuthDownloadLink href="/api/manufacturer/reports/hakedis" className={BTN_SECONDARY}>
              <Download className="h-3.5 w-3.5" />Hakediş CSV
            </AuthDownloadLink>
            <button type="button" onClick={() => setOpenInv(true)} className={BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />Fatura Yükle / Kaydet
            </button>
          </>
        }
      />

      <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-[#1F5EFF]/25 bg-[#EBF2FF]/60 px-4 py-2.5 text-xs text-[#0B1F3A]">
        <ShieldCheck className="h-4 w-4 text-[#1F5EFF] shrink-0" />
        <span>{notice}</span>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3.5 md:grid-cols-4">
        <KpiCard label="Toplam Sözleşme" value={formatCurrency(summary.totalContract)} icon={<Wallet className="h-4 w-4" />} tone="navy" />
        <KpiCard label="Toplam Faturalanan" value={formatCurrency(summary.totalInvoiced)} tone="blue" />
        <KpiCard label="Ödenen Tutar" value={formatCurrency(summary.totalPaid)} tone="green" />
        <KpiCard label="Bekleyen Alacak" value={formatCurrency(summary.totalPending)} subtext={`${summary.earnedMilestones} hak edilmiş aşama`} tone="amber" />
      </div>

      <Card className="mb-5" title="Sipariş Bazlı Dinamik Hakediş Planları" subtitle="Her siparişin kendi sözleşmesel ödeme oranları (ör. %30/%50/%20 veya %30/%40/%30) ayrı yönetilir" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
              <tr>
                <th className="px-5 py-3">EXM-PO</th>
                <th className="px-4 py-3">Hakediş Aşaması</th>
                <th className="px-3 py-3 text-center">Oran</th>
                <th className="px-4 py-3 text-right">Tutar</th>
                <th className="px-4 py-3">Vade / Ödeme Ref</th>
                <th className="px-5 py-3">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {milestones.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-mono font-bold text-[#0B1F3A]">{m.poNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#0B1F3A]">{m.milestoneOrder}. {m.titleTr}</div>
                    <div className="text-[10px] text-[#526071]">{m.triggerCondition}</div>
                  </td>
                  <td className="px-3 py-3 text-center font-mono font-bold">%{m.percentage}</td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-[#0B1F3A]">{formatCurrency(m.amount, m.currency)}</td>
                  <td className="px-4 py-3 text-[11px] text-[#526071]">
                    <div className="tabular-nums">{m.dueDate || "—"}</div>
                    {m.paymentReference && <div className="font-mono text-[#007A4D]">{m.paymentReference}</div>}
                  </td>
                  <td className="px-5 py-3"><StatusBadge status={m.status} size="xs" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mb-5" title="EXIMERA'ya Düzenlenen Faturalar" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
              <tr>
                <th className="px-5 py-3">Fatura No / EXM-PO</th>
                <th className="px-4 py-3">Tarih / Vade</th>
                <th className="px-4 py-3 text-right">Fatura Tutarı</th>
                <th className="px-4 py-3 text-right">Ödenen / Kalan</th>
                <th className="px-4 py-3">Not / Eksik Belge</th>
                <th className="px-4 py-3">Durum</th>
                <th className="px-5 py-3 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => {
                const rem = Math.max(0, inv.amount - inv.paidAmount);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-mono font-bold text-[#0B1F3A]">{inv.invoiceNo}</div>
                      <div className="font-mono text-[11px] text-[#1F5EFF]">{inv.poNumber}</div>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-[11px]">
                      <div>{inv.invoiceDate}</div>
                      <div className="font-semibold text-[#0B1F3A]">Vade: {inv.dueDate}</div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold tabular-nums">{formatCurrency(inv.amount, inv.currency)}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums">
                      <div className="text-[#00A86B] font-semibold">{formatCurrency(inv.paidAmount, inv.currency)}</div>
                      {rem > 0 && <div className="text-[11px] font-bold text-amber-700">Kalan: {formatCurrency(rem, inv.currency)}</div>}
                    </td>
                    <td className="px-4 py-3.5 text-[11px] max-w-xs">
                      {inv.missingDocsNote ? (
                        <span className="rounded bg-amber-50 px-2 py-0.5 text-amber-800 font-medium">{inv.missingDocsNote}</span>
                      ) : (
                        <span className="text-[#526071]">{inv.paymentReference || inv.notes || "—"}</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5"><StatusBadge status={inv.status} size="xs" /></td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {rem > 0 && (
                        <button
                          type="button"
                          onClick={() => requestPayment(inv.id)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#EBF2FF] px-2.5 py-1 text-[11px] font-semibold text-[#1749CC] hover:bg-[#1F5EFF] hover:text-white cursor-pointer"
                        >
                          <Send className="h-3 w-3" />Ödeme Talebi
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

      {requests.length > 0 && (
        <Card title="Gönderilen Ödeme Talepleri" noPad>
          <div className="divide-y divide-slate-100 text-xs">
            {requests.map((r) => (
              <div key={r.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <span className="font-mono font-bold text-[#0B1F3A]">{r.poNumber}</span> · {r.requestedBy}
                  <div className="text-[11px] text-[#526071]">{r.note}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold tabular-nums">{formatCurrency(r.requestedAmount, r.currency)}</span>
                  <StatusBadge status={r.status} size="xs" />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal open={openInv} onClose={() => setOpenInv(false)} title="EXIMERA'ya Yeni Fatura Kaydet" subtitle="Alıcı ünvanı: EXIMERA SUPPLY CHAIN A.Ş. (Ödeme onayı merkezde yapılır)">
        <form onSubmit={submitInvoice} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={LABEL_CLS}>Sipariş (EXM-PO) *</label>
            <select required className={INPUT_CLS} value={invForm.orderId} onChange={(e) => setInvForm({ ...invForm, orderId: e.target.value })}>
              {orders.map((o) => <option key={o.id} value={o.id}>{o.poNumber} — {o.productName}</option>)}
            </select>
          </div>
          <div><label className={LABEL_CLS}>Fatura No *</label><input required className={INPUT_CLS} value={invForm.invoiceNo} onChange={(e) => setInvForm({ ...invForm, invoiceNo: e.target.value })} placeholder="ANC2025000000450" /></div>
          <div>
            <label className={LABEL_CLS}>Para Birimi</label>
            <select className={INPUT_CLS} value={invForm.currency} onChange={(e) => setInvForm({ ...invForm, currency: e.target.value })}>
              <option value="USD">USD</option><option value="EUR">EUR</option><option value="TRY">TRY</option>
            </select>
          </div>
          <div><label className={LABEL_CLS}>Fatura Tarihi *</label><input type="date" required className={INPUT_CLS} value={invForm.invoiceDate} onChange={(e) => setInvForm({ ...invForm, invoiceDate: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Vade Tarihi *</label><input type="date" required className={INPUT_CLS} value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Fatura Tutarı *</label><input type="number" step="0.01" required className={INPUT_CLS} value={invForm.amount} onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Açıklama / Hakediş Notu</label><textarea rows={2} className={INPUT_CLS} value={invForm.notes} onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenInv(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Faturayı İlet</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
