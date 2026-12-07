"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Download, Eye, Lock, ShieldCheck } from "lucide-react";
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
import { formatCurrency, formatDateTr, formatNumber } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

interface OrderItem {
  id: string;
  poNumber: string;
  productCode: string;
  productName: string;
  productVersionNo: number;
  lockedTechnicalSpec: string;
  quantity: number;
  unit: string;
  unitPurchasePrice: number | null;
  totalContractAmount: number | null;
  currency: string;
  incoterm: string;
  paymentTerms: string;
  productionStartDate: string;
  productionEndDate: string;
  confirmedDeliveryDate: string;
  packagingConditions: string;
  qualityRequirements: string;
  destinationCountry: string;
  destinationPort: string;
  manufacturerResponsibilities: string;
  sampleRequired: boolean;
  sampleApproved: boolean;
  status: string;
  progressPct: number;
  currentStage: string;
  history: { id: string; action: string; newStatus: string; note: string; actorName: string; createdAt: string }[];
  milestones: { id: string; titleTr: string; percentage: number; amount: number; currency: string; status: string }[];
}

export default function SiparislerPage() {
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [canCommercial, setCanCommercial] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<OrderItem | null>(null);
  const [actionOrder, setActionOrder] = useState<OrderItem | null>(null);
  const [actionForm, setActionForm] = useState({
    action: "onayla",
    confirmedDeliveryDate: "",
    note: "",
  });
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/orders");
    if (res.ok) {
      const d = await res.json();
      setOrders(d.orders || []);
      setCanCommercial(Boolean(d.canCommercial));
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function submitAction(e: React.FormEvent) {
    e.preventDefault();
    if (!actionOrder) return;
    const res = await authFetch("/api/manufacturer/orders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: actionOrder.id, ...actionForm }),
    });
    const out = await res.json();
    if (res.ok) {
      setActionOrder(null);
      setToast({ type: "success", text: `Sipariş işlemi tarihçeye kaydedildi ve EXIMERA CORE ile senkronize edildi.` });
      load();
    } else {
      setToast({ type: "error", text: out.error || "İşlem yetkiniz yok veya hata oluştu." });
    }
  }

  if (loading) return <LoadingPanel />;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Siparişlerim (EXM-PO)"
        subtitle="EXIMERA merkezi tarafından atanmış satın alma siparişleri, kilitli ürün spesifikasyonları ve termin teyidi"
        actions={
          <AuthDownloadLink href="/api/manufacturer/reports/siparisler" className={BTN_SECONDARY}>
            <Download className="h-3.5 w-3.5" />CSV Rapor
          </AuthDownloadLink>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-[#526071]">
        <span className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#00A86B] shrink-0" />
          Nihai alıcı kimliği, alıcı sözleşmesi, EXIMERA satış fiyatı ve kâr marjı bu portal veritabanına <strong>aktarılmaz</strong>.
        </span>
        {!canCommercial && (
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-[#0B1F3A]">
            <Lock className="h-3 w-3" />Fiyat sütunları rolünüz için maskelenmiştir
          </span>
        )}
      </div>

      <Card noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
              <tr>
                <th className="px-5 py-3">EXM-PO No</th>
                <th className="px-4 py-3">Ürün & Kilitli Ver.</th>
                <th className="px-4 py-3 text-right">Miktar</th>
                {canCommercial && <th className="px-4 py-3 text-right">Sözleşme Bedeli</th>}
                <th className="px-4 py-3">Teslim Limanı</th>
                <th className="px-4 py-3">Termin</th>
                <th className="px-4 py-3">İlerleme / Aşama</th>
                <th className="px-4 py-3">Durum</th>
                <th className="px-5 py-3 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="font-mono font-bold text-[#0B1F3A]">{o.poNumber}</div>
                    <div className="text-[10px] text-[#526071]">{o.incoterm}</div>
                  </td>
                  <td className="px-4 py-3.5 max-w-[220px]">
                    <div className="font-semibold text-[#0B1F3A] truncate">{o.productName}</div>
                    <div className="text-[10px] text-[#526071]">
                      {o.productCode} · <span className="font-mono">Spec v{o.productVersionNo} (Kilitli)</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold tabular-nums">
                    {formatNumber(o.quantity)} {o.unit}
                  </td>
                  {canCommercial && (
                    <td className="px-4 py-3.5 text-right tabular-nums">
                      <div className="font-bold text-[#0B1F3A]">
                        {o.totalContractAmount !== null ? formatCurrency(o.totalContractAmount, o.currency) : "—"}
                      </div>
                      <div className="text-[10px] text-[#526071]">
                        {o.unitPurchasePrice !== null ? `${formatCurrency(o.unitPurchasePrice, o.currency)}/${o.unit}` : ""}
                      </div>
                    </td>
                  )}
                  <td className="px-4 py-3.5 text-[#526071]">
                    <div className="font-medium text-[#0B1F3A]">{o.destinationCountry}</div>
                    <div className="text-[10px]">{o.destinationPort}</div>
                  </td>
                  <td className="px-4 py-3.5 tabular-nums text-[11px]">
                    <div>Bitiş: <strong className="text-[#0B1F3A]">{o.productionEndDate}</strong></div>
                    <div className="text-[#526071]">Teslim: {o.confirmedDeliveryDate}</div>
                  </td>
                  <td className="px-4 py-3.5 w-36">
                    <div className="flex items-center justify-between text-[10px] mb-1">
                      <span className="truncate text-[#526071]">{o.currentStage}</span>
                      <span className="font-bold tabular-nums text-[#0B1F3A]">%{o.progressPct}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          o.status === "gecikmede" ? "bg-red-500" : o.progressPct === 100 ? "bg-[#00A86B]" : "bg-[#1F5EFF]"
                        }`}
                        style={{ width: `${o.progressPct}%` }}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={o.status} size="xs" />
                    {o.sampleRequired && !o.sampleApproved && (
                      <div className="mt-1 text-[10px] font-semibold text-amber-700">Numune onayı bekliyor</div>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => setDetail(o)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-[#0B1F3A] hover:bg-slate-100 cursor-pointer"
                    >
                      <Eye className="h-3 w-3" />Detay
                    </button>
                    {o.status !== "tamamlandi" && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionOrder(o);
                          setActionForm({ action: "termin_teyit", confirmedDeliveryDate: o.confirmedDeliveryDate, note: "" });
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-[#EBF2FF] px-2 py-1 text-[11px] font-semibold text-[#1749CC] hover:bg-[#1F5EFF] hover:text-white cursor-pointer"
                      >
                        <CheckCircle2 className="h-3 w-3" />Onay / Termin
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} wide title={`Sipariş Detayı: ${detail?.poNumber ?? ""}`} subtitle={detail?.productName}>
        {detail && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2">
              <StatusBadge status={detail.status} />
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-[#0B1F3A]">{detail.incoterm} · {detail.destinationCountry} ({detail.destinationPort})</span>
              <span className="rounded-full bg-[#EBF2FF] px-2.5 py-0.5 font-mono font-semibold text-[#1749CC]">Muhatap: EXIMERA SUPPLY CHAIN A.Ş.</span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-3.5">
              <div className="text-[10px] font-bold uppercase text-[#526071]">Kilitli Teknik Şartname (Ürün Versiyon v{detail.productVersionNo})</div>
              <p className="mt-1 text-[#0B1F3A] leading-relaxed">{detail.lockedTechnicalSpec}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-100 p-3">
                <div className="text-[10px] font-bold uppercase text-[#526071]">Ambalaj Koşulları</div>
                <p className="mt-1 text-[#172033]">{detail.packagingConditions || "—"}</p>
              </div>
              <div className="rounded-lg border border-slate-100 p-3">
                <div className="text-[10px] font-bold uppercase text-[#526071]">Kalite Gereklilikleri</div>
                <p className="mt-1 text-[#172033]">{detail.qualityRequirements || "—"}</p>
              </div>
              <div className="rounded-lg border border-slate-100 p-3">
                <div className="text-[10px] font-bold uppercase text-[#526071]">Ödeme Koşulu</div>
                <p className="mt-1 text-[#172033]">{detail.paymentTerms}</p>
              </div>
              <div className="rounded-lg border border-slate-100 p-3">
                <div className="text-[10px] font-bold uppercase text-[#526071]">Üretici Sorumlulukları</div>
                <p className="mt-1 text-[#172033]">{detail.manufacturerResponsibilities || "—"}</p>
              </div>
            </div>

            {detail.milestones.length > 0 && (
              <div>
                <h4 className="font-bold text-[#0B1F3A] mb-2">Hakediş Planı</h4>
                <div className="grid gap-2 sm:grid-cols-3">
                  {detail.milestones.map((m) => (
                    <div key={m.id} className="rounded-lg border border-slate-200 p-2.5">
                      <div className="font-bold text-[#0B1F3A]">%{m.percentage} · {m.titleTr}</div>
                      <div className="mt-1 font-mono font-bold text-[#1F5EFF] tabular-nums">{formatCurrency(m.amount, m.currency)}</div>
                      <div className="mt-1"><StatusBadge status={m.status} size="xs" /></div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h4 className="font-bold text-[#0B1F3A] mb-2">İşlem Tarihçesi</h4>
              <div className="space-y-2">
                {detail.history.map((h) => (
                  <div key={h.id} className="border-l-2 border-[#1F5EFF] pl-3 py-0.5">
                    <div className="font-semibold text-[#0B1F3A]">{h.action} — <span className="font-normal text-[#526071]">{h.actorName} ({formatDateTr(h.createdAt)})</span></div>
                    <div className="text-[#526071]">{h.note}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              <Link href="/uretici/panel/numuneler" className={BTN_SECONDARY}>Numuneler</Link>
              <Link href="/uretici/panel/uretim" className={BTN_PRIMARY}>Üretim WIP Güncelle</Link>
              <Link href="/uretici/panel/evraklar" className={BTN_SECONDARY}>Evraklar</Link>
              <Link href="/uretici/panel/paketleme" className={BTN_SECONDARY}>Paketleme & Etiket</Link>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(actionOrder)} onClose={() => setActionOrder(null)} title={`Sipariş Aksiyonu: ${actionOrder?.poNumber ?? ""}`}>
        <form onSubmit={submitAction} className="space-y-3.5">
          <div>
            <label className={LABEL_CLS}>İşlem Türü</label>
            <select className={INPUT_CLS} value={actionForm.action} onChange={(e) => setActionForm({ ...actionForm, action: e.target.value })}>
              <option value="onayla">Siparişi Kabul Et & Onayla</option>
              <option value="termin_teyit">Termin Teyidi Ver</option>
              <option value="revizyon_talep">Revizyon Talep Et</option>
              <option value="kapasite_yetersiz">Kapasite Yetersizliği Bildir</option>
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Teyit Edilen Teslim Tarihi</label>
            <input type="date" className={INPUT_CLS} value={actionForm.confirmedDeliveryDate} onChange={(e) => setActionForm({ ...actionForm, confirmedDeliveryDate: e.target.value })} />
          </div>
          <div>
            <label className={LABEL_CLS}>Açıklama (Tarihçeye işlenir) *</label>
            <textarea rows={3} required className={INPUT_CLS} value={actionForm.note} onChange={(e) => setActionForm({ ...actionForm, note: e.target.value })} placeholder="EXIMERA operasyon masasına iletilecek teyit / açıklama..." />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setActionOrder(null)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Onayla & Gönder</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
