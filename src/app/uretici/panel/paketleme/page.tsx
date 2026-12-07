"use client";

import React, { useEffect, useState } from "react";
import { Box, CheckCircle2, Download, Plus, Printer, QrCode, Truck } from "lucide-react";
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
import { formatNumber } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

interface PkgPlan {
  id: string;
  poNumber: string;
  productCode: string;
  productName: string;
  originCountry: string;
  packagingType: string;
  cartonCount: number;
  palletCount: number;
  qtyPerCarton: number;
  unit: string;
  netWeightKg: number;
  grossWeightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  totalCbm: number;
  lotNumber: string;
  productionDate: string;
  expiryDate: string | null;
  labelSampleUploaded: boolean;
  eximeraLabelApproved: boolean;
  status: string;
}

interface LoadingPrep {
  id: string;
  poNumber: string;
  readyDate: string;
  cartonCount: number;
  palletCount: number;
  netWeightKg: number;
  grossWeightKg: number;
  loadingAddress: string;
  addressVerified: boolean;
  checklist: { label: string; checked: boolean }[];
  containerNo: string;
  sealNo: string;
  vehiclePlate: string;
  photoNotes: string;
  status: string;
}

interface LabelPreview {
  plan: PkgPlan;
  manufacturerName: string;
  cartonNo: number;
  palletNo: number;
  barcodeText: string;
  qrDataUrl: string;
}

// Deterministic decorative Code-128 style crisp SVG barcode matching barcodeText
function BarcodeSvg({ code }: { code: string }) {
  const bars: { x: number; w: number }[] = [];
  let x = 2;
  for (let i = 0; i < code.length; i++) {
    const ch = code.charCodeAt(i);
    const w1 = (ch % 3) + 1;
    const g1 = ((ch >> 2) % 2) + 1;
    const w2 = ((ch >> 3) % 2) + 1;
    const g2 = ((ch >> 4) % 2) + 1;
    bars.push({ x, w: w1 });
    x += w1 + g1;
    bars.push({ x, w: w2 });
    x += w2 + g2;
  }
  return (
    <svg viewBox={`0 0 ${Math.max(x + 2, 140)} 36`} className="h-9 w-full max-w-[260px]" aria-label={code}>
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={0} width={b.w} height={36} fill="#0B1F3A" />
      ))}
    </svg>
  );
}

export default function PaketlemePage() {
  const [plans, setPlans] = useState<PkgPlan[]>([]);
  const [loadings, setLoadings] = useState<LoadingPrep[]>([]);
  const [orders, setOrders] = useState<{ id: string; poNumber: string; productName: string }[]>([]);
  const [tab, setTab] = useState<"paketleme" | "yukleme">("paketleme");
  const [loading, setLoading] = useState(true);
  const [openPkg, setOpenPkg] = useState(false);
  const [labelPreview, setLabelPreview] = useState<LabelPreview | null>(null);
  const [sealEdits, setSealEdits] = useState<Record<string, { containerNo: string; sealNo: string }>>({});
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [pkgForm, setPkgForm] = useState({
    orderId: "",
    packagingType: "ISPM-15 Palet + VCI Streç Film",
    cartonCount: "100",
    palletCount: "50",
    qtyPerCarton: "500",
    unit: "Kg",
    netWeightKg: "50000",
    grossWeightKg: "51800",
    lengthCm: "110",
    widthCm: "110",
    heightCm: "85",
    lotNumber: "LOT-2025-NEW",
    productionDate: new Date().toISOString().slice(0, 10),
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/packaging");
    if (res.ok) {
      const d = await res.json();
      setPlans(d.plans || []);
      setLoadings(d.loadings || []);
      setOrders(d.orders || []);
      if (d.orders?.[0] && !pkgForm.orderId) setPkgForm((p) => ({ ...p, orderId: d.orders[0].id }));
    }
    setLoading(false);
  }

  useEffect(() => {
    const apply = (t: string | null) => setTab(t === "yukleme" ? "yukleme" : "paketleme");
    if (typeof window !== "undefined") {
      apply(new URLSearchParams(window.location.search).get("tab"));
      const handler = (e: Event) => apply((e as CustomEvent<string>).detail);
      window.addEventListener("exm:tab", handler);
      load();
      return () => window.removeEventListener("exm:tab", handler);
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openLabel(planId: string, cartonNo = 1, palletNo = 1) {
    const res = await authFetch(`/api/manufacturer/packaging?labelFor=${encodeURIComponent(planId)}&cartonNo=${cartonNo}&palletNo=${palletNo}`);
    if (res.ok) {
      setLabelPreview(await res.json());
    }
  }

  async function createPlan(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/packaging", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "packaging", ...pkgForm }),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenPkg(false);
      setToast({ type: "success", text: `Paketleme planı eklendi (Otomatik CBM: ${out.totalCbm} m³).` });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Hata oluştu." });
    }
  }

  async function patchPlan(id: string, body: Record<string, unknown>) {
    const res = await authFetch("/api/manufacturer/packaging", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...body }),
    });
    const out = await res.json();
    if (res.ok) {
      setToast({ type: "success", text: "Paketleme / etiket durumu güncellendi." });
      load();
    } else {
      setToast({ type: "error", text: out.error || "İşlem engellendi." });
    }
  }

  async function saveLoading(lp: LoadingPrep, nextChecklist?: { label: string; checked: boolean }[]) {
    const ed = sealEdits[lp.id] || { containerNo: lp.containerNo, sealNo: lp.sealNo };
    const res = await authFetch("/api/manufacturer/packaging", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "loading",
        id: lp.id,
        containerNo: ed.containerNo,
        sealNo: ed.sealNo,
        checklist: nextChecklist ?? lp.checklist,
        status: ed.sealNo ? "yuklendi" : lp.status,
      }),
    });
    if (res.ok) {
      setToast({ type: "success", text: "Yükleme hazırlığı / mühür bilgisi güncellendi." });
      load();
    }
  }

  if (loading) return <LoadingPanel />;

  const liveCbm = (
    ((Number(pkgForm.lengthCm) || 0) * (Number(pkgForm.widthCm) || 0) * (Number(pkgForm.heightCm) || 0)) /
    1_000_000 *
    (Number(pkgForm.palletCount) > 0 ? Number(pkgForm.palletCount) : Number(pkgForm.cartonCount) || 1)
  ).toFixed(2);

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Paketleme, EXIMERA Etiket & Çıkış Hazırlığı"
        subtitle="Otomatik CBM hesabı, yazdırılabilir QR/Barkod EXIMERA koli etiketleri ve fabrika yükleme hazırlığı"
        actions={
          <>
            <AuthDownloadLink href="/api/manufacturer/reports/paketleme" className={BTN_SECONDARY}>
              <Download className="h-3.5 w-3.5" />Paketleme CSV
            </AuthDownloadLink>
            <button type="button" onClick={() => setOpenPkg(true)} className={BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />Yeni Paketleme Planı
            </button>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab("paketleme")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            tab === "paketleme" ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"
          }`}
        >
          <Box className="h-3.5 w-3.5" />Paketleme & EXIMERA QR Etiket
        </button>
        <button
          type="button"
          onClick={() => setTab("yukleme")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            tab === "yukleme" ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"
          }`}
        >
          <Truck className="h-3.5 w-3.5" />Fabrika Çıkış & Yükleme Hazırlığı ({loadings.length})
        </button>
      </div>

      {tab === "paketleme" && (
        <div className="grid gap-5 lg:grid-cols-2">
          {plans.map((p) => (
            <Card key={p.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-xs font-extrabold text-[#1F5EFF]">{p.poNumber} · {p.productCode}</div>
                  <h3 className="mt-0.5 text-sm font-bold text-[#0B1F3A]">{p.productName}</h3>
                  <div className="text-[11px] text-[#526071] mt-0.5">{p.packagingType}</div>
                </div>
                <StatusBadge status={p.status} size="xs" />
              </div>

              <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded-lg bg-[#F5F7FA] p-2">
                  <div className="text-[10px] text-[#526071]">Koli</div>
                  <div className="font-bold tabular-nums text-[#0B1F3A]">{formatNumber(p.cartonCount)}</div>
                </div>
                <div className="rounded-lg bg-[#F5F7FA] p-2">
                  <div className="text-[10px] text-[#526071]">Palet</div>
                  <div className="font-bold tabular-nums text-[#0B1F3A]">{formatNumber(p.palletCount)}</div>
                </div>
                <div className="rounded-lg bg-[#F5F7FA] p-2">
                  <div className="text-[10px] text-[#526071]">Net / Brüt</div>
                  <div className="font-bold tabular-nums text-[#0B1F3A] text-[11px]">{formatNumber(p.netWeightKg / 1000, 1)}/{formatNumber(p.grossWeightKg / 1000, 1)}T</div>
                </div>
                <div className="rounded-lg bg-[#EBF2FF] p-2">
                  <div className="text-[10px] text-[#1749CC] font-semibold">Toplam CBM</div>
                  <div className="font-extrabold tabular-nums text-[#1F5EFF]">{p.totalCbm.toFixed(2)}</div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap justify-between gap-2 text-[11px] text-[#526071]">
                <span>Ölçü: {p.lengthCm}×{p.widthCm}×{p.heightCm} cm · Lot: <strong className="font-mono text-[#0B1F3A]">{p.lotNumber}</strong></span>
                <span>Menşe: <strong className="text-[#0B1F3A]">{p.originCountry}</strong> (Yasal olarak korunur)</span>
              </div>

              <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] flex items-center justify-between">
                <span>EXIMERA Etiket Onayı:</span>
                {p.eximeraLabelApproved ? (
                  <span className="inline-flex items-center gap-1 font-bold text-[#00A86B]"><CheckCircle2 className="h-3.5 w-3.5" />Onaylandı</span>
                ) : (
                  <span className="font-semibold text-amber-700">Onay Bekliyor (Zorunlu)</span>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button type="button" onClick={() => openLabel(p.id, 1, 1)} className={BTN_NAVY}>
                  <QrCode className="h-3.5 w-3.5" />QR Koli Etiketi (PDF/Yazdır)
                </button>
                {!p.eximeraLabelApproved && (
                  <button
                    type="button"
                    onClick={() => patchPlan(p.id, { status: "tamamlandi" })}
                    className={BTN_SECONDARY}
                    title="EXIMERA onayı olmadan kilit kuralını test edin"
                  >
                    Tamamla (Kilit Testi)
                  </button>
                )}
                {p.eximeraLabelApproved && p.status !== "tamamlandi" && (
                  <button
                    type="button"
                    onClick={() => patchPlan(p.id, { status: "tamamlandi" })}
                    className={BTN_PRIMARY}
                  >
                    Paketlemeyi Tamamla
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "yukleme" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-[#526071]">
            <strong>Kapsam Ayrımı:</strong> Bu ekran yalnızca üreticinin kendi fabrikasındaki çıkış ve yükleme hazırlığını yönetir. Konteyner rezervasyonu, navlun fiyatlandırması, taşıyıcı seçimi ve uluslararası tracking <strong>EXIMERA Freight Forwarder Portalı</strong>&apos;na aittir.
          </div>
          {loadings.map((lp) => {
            const ed = sealEdits[lp.id] || { containerNo: lp.containerNo, sealNo: lp.sealNo };
            return (
              <Card key={lp.id} title={`${lp.poNumber} — Fabrika Yükleme Hazırlığı`} subtitle={`Hazır Tarihi: ${lp.readyDate} · ${lp.loadingAddress}`} headerRight={<StatusBadge status={lp.status} />}>
                <div className="grid gap-5 lg:grid-cols-12">
                  <div className="lg:col-span-6 space-y-2">
                    <div className="text-xs font-bold text-[#0B1F3A] mb-1">Yükleme Kontrol Listesi</div>
                    {lp.checklist.map((item, idx) => (
                      <label key={idx} className="flex items-center gap-2.5 rounded-lg border border-slate-100 bg-[#F5F7FA] px-3 py-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={(e) => {
                            const next = lp.checklist.map((c, i) => (i === idx ? { ...c, checked: e.target.checked } : c));
                            saveLoading(lp, next);
                          }}
                        />
                        <span className={item.checked ? "line-through text-[#526071]" : "text-[#0B1F3A]"}>{item.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="lg:col-span-6 space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg bg-[#F5F7FA] p-2.5"><div className="text-[10px] text-[#526071]">Koli / Palet</div><div className="font-bold tabular-nums">{lp.cartonCount} koli · {lp.palletCount} palet</div></div>
                      <div className="rounded-lg bg-[#F5F7FA] p-2.5"><div className="text-[10px] text-[#526071]">Net / Brüt (kg)</div><div className="font-bold tabular-nums">{formatNumber(lp.netWeightKg)} / {formatNumber(lp.grossWeightKg)}</div></div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className={LABEL_CLS}>Konteyner No (Geldiğinde)</label>
                        <input className={`${INPUT_CLS} font-mono`} value={ed.containerNo} onChange={(e) => setSealEdits({ ...sealEdits, [lp.id]: { ...ed, containerNo: e.target.value } })} placeholder="MSCU-..." />
                      </div>
                      <div>
                        <label className={LABEL_CLS}>Mühür (Seal) No</label>
                        <input className={`${INPUT_CLS} font-mono`} value={ed.sealNo} onChange={(e) => setSealEdits({ ...sealEdits, [lp.id]: { ...ed, sealNo: e.target.value } })} placeholder="EXM-SL-..." />
                      </div>
                    </div>
                    <p className="text-[11px] text-[#526071]">{lp.photoNotes}</p>
                    <button type="button" onClick={() => saveLoading(lp)} className={BTN_PRIMARY}>
                      Konteyner & Mühür Kaydet
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Packaging Plan Modal */}
      <Modal open={openPkg} onClose={() => setOpenPkg(false)} wide title="Yeni Paketleme Planı Oluştur">
        <form onSubmit={createPlan} className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <label className={LABEL_CLS}>Sipariş *</label>
            <select required className={INPUT_CLS} value={pkgForm.orderId} onChange={(e) => setPkgForm({ ...pkgForm, orderId: e.target.value })}>
              {orders.map((o) => <option key={o.id} value={o.id}>{o.poNumber} — {o.productName}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Ambalaj Türü *</label><input required className={INPUT_CLS} value={pkgForm.packagingType} onChange={(e) => setPkgForm({ ...pkgForm, packagingType: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Parti / Lot No *</label><input required className={INPUT_CLS} value={pkgForm.lotNumber} onChange={(e) => setPkgForm({ ...pkgForm, lotNumber: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Koli Adedi</label><input type="number" required className={INPUT_CLS} value={pkgForm.cartonCount} onChange={(e) => setPkgForm({ ...pkgForm, cartonCount: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Palet Adedi</label><input type="number" required className={INPUT_CLS} value={pkgForm.palletCount} onChange={(e) => setPkgForm({ ...pkgForm, palletCount: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Koli İçi Miktar ({pkgForm.unit})</label><input type="number" required className={INPUT_CLS} value={pkgForm.qtyPerCarton} onChange={(e) => setPkgForm({ ...pkgForm, qtyPerCarton: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>En (cm)</label><input type="number" required className={INPUT_CLS} value={pkgForm.lengthCm} onChange={(e) => setPkgForm({ ...pkgForm, lengthCm: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Boy (cm)</label><input type="number" required className={INPUT_CLS} value={pkgForm.widthCm} onChange={(e) => setPkgForm({ ...pkgForm, widthCm: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Yükseklik (cm)</label><input type="number" required className={INPUT_CLS} value={pkgForm.heightCm} onChange={(e) => setPkgForm({ ...pkgForm, heightCm: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Net Ağırlık (kg)</label><input type="number" required className={INPUT_CLS} value={pkgForm.netWeightKg} onChange={(e) => setPkgForm({ ...pkgForm, netWeightKg: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Brüt Ağırlık (kg)</label><input type="number" required className={INPUT_CLS} value={pkgForm.grossWeightKg} onChange={(e) => setPkgForm({ ...pkgForm, grossWeightKg: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Üretim Tarihi</label><input type="date" required className={INPUT_CLS} value={pkgForm.productionDate} onChange={(e) => setPkgForm({ ...pkgForm, productionDate: e.target.value })} /></div>
          <div className="sm:col-span-3 rounded-lg bg-[#EBF2FF] px-4 py-2.5 text-xs font-bold text-[#0B1F3A] flex justify-between">
            <span>Otomatik Hesaplanan Hacim (CBM):</span>
            <span className="font-mono text-[#1F5EFF]">{liveCbm} m³</span>
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenPkg(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Planı Kaydet</button>
          </div>
        </form>
      </Modal>

      {/* Printable EXIMERA QR & Barcode Carton Label Modal */}
      <Modal open={Boolean(labelPreview)} onClose={() => setLabelPreview(null)} title="EXIMERA Standart Koli / Palet Etiketi" subtitle="PDF olarak kaydetmek veya termal yazıcıya göndermek için Yazdır butonunu kullanın.">
        {labelPreview && (
          <div className="space-y-4">
            <div className="print-only-label rounded-xl border-2 border-[#0B1F3A] bg-white p-5 text-[#0B1F3A]">
              <div className="flex items-center justify-between border-b-2 border-[#0B1F3A] pb-3">
                <div>
                  <div className="text-lg font-extrabold tracking-[0.15em]">EXIMERA</div>
                  <div className="text-[10px] font-bold tracking-[0.12em] uppercase text-[#526071]">SUPPLY CHAIN · EXPORT SHIPPING LABEL</div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-[10px] text-[#526071]">PO REFERANSI</div>
                  <div className="text-sm font-extrabold">{labelPreview.plan.poNumber}</div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-12 gap-4 items-center">
                <div className="col-span-8 space-y-2 text-xs">
                  <div>
                    <div className="text-[9px] font-bold uppercase text-[#526071]">ÜRÜN / SKU</div>
                    <div className="font-mono font-bold text-sm">{labelPreview.plan.productCode}</div>
                    <div className="font-semibold leading-snug">{labelPreview.plan.productName}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div><span className="text-[9px] font-bold uppercase text-[#526071] block">LOT / PARTİ</span><span className="font-mono font-bold">{labelPreview.plan.lotNumber}</span></div>
                    <div><span className="text-[9px] font-bold uppercase text-[#526071] block">MİKTAR</span><span className="font-bold">{labelPreview.plan.qtyPerCarton} {labelPreview.plan.unit}</span></div>
                    <div><span className="text-[9px] font-bold uppercase text-[#526071] block">KOLİ NO</span><span className="font-mono font-bold">{labelPreview.cartonNo} / {labelPreview.plan.cartonCount}</span></div>
                    <div><span className="text-[9px] font-bold uppercase text-[#526071] block">PALET NO</span><span className="font-mono font-bold">{labelPreview.palletNo} / {labelPreview.plan.palletCount || 1}</span></div>
                    <div><span className="text-[9px] font-bold uppercase text-[#526071] block">ÜRETİM TARİHİ</span><span className="font-mono">{labelPreview.plan.productionDate}</span></div>
                    <div><span className="text-[9px] font-bold uppercase text-[#526071] block">MENŞE (ZORUNLU)</span><span className="font-extrabold">MADE IN {labelPreview.plan.originCountry.toUpperCase()}</span></div>
                  </div>
                </div>
                <div className="col-span-4 flex flex-col items-center justify-center rounded-lg border border-slate-200 p-2">
                  <img src={labelPreview.qrDataUrl} alt="EXIMERA QR Kodu" className="h-32 w-32" />
                  <span className="mt-1 text-[9px] font-mono text-[#526071]">QR DOĞRULAMA</span>
                </div>
              </div>

              <div className="mt-4 border-t border-slate-300 pt-3 flex flex-col items-center">
                <BarcodeSvg code={labelPreview.barcodeText} />
                <div className="mt-1 font-mono text-[11px] font-bold tracking-[0.18em]">{labelPreview.barcodeText}</div>
              </div>

              <div className="mt-3 border-t border-slate-200 pt-2 flex justify-between text-[9px] text-[#526071]">
                <span>Yasal Üretici: {labelPreview.manufacturerName}</span>
                <span>Durum: {labelPreview.plan.eximeraLabelApproved ? "EXIMERA ONAYLI" : "TASLAK — ONAY GEREKLİ"}</span>
              </div>
            </div>

            <div className="no-print flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <label>Koli #:</label>
                <input
                  type="number"
                  min={1}
                  max={labelPreview.plan.cartonCount}
                  value={labelPreview.cartonNo}
                  onChange={(e) => openLabel(labelPreview.plan.id, Math.max(1, Number(e.target.value) || 1), labelPreview.palletNo)}
                  className="w-20 rounded border border-slate-200 px-2 py-1 text-xs"
                />
              </div>
              <button type="button" onClick={() => window.print()} className={BTN_PRIMARY}>
                <Printer className="h-3.5 w-3.5" />PDF Olarak Kaydet / Yazdır
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
