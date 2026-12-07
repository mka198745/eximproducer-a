"use client";

import React, { useEffect, useState } from "react";
import { Factory, MapPin, Plus, Wrench } from "lucide-react";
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
import { formatNumber } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";

interface FactoryItem {
  id: string;
  code: string;
  name: string;
  country: string;
  city: string;
  address: string;
  productionAreaSqm: number;
  warehouseAreaSqm: number;
  productGroups: string[];
  machinerySummary: string;
  monthlyCapacity: number;
  annualCapacity: number;
  capacityUnit: string;
  currentUtilizationPct: number;
  shiftPattern: string;
  workingDaysPerWeek: number;
  maintenanceStatus: string;
  nextMaintenanceDate: string | null;
  imageUrl: string | null;
}

interface LineItem {
  id: string;
  factoryId: string;
  lineCode: string;
  name: string;
  productGroup: string;
  machineryList: string;
  monthlyCapacity: number;
  allocatedCapacity: number;
  unit: string;
  shifts: number;
  status: string;
}

export default function FabrikalarPage() {
  const [factories, setFactories] = useState<FactoryItem[]>([]);
  const [lines, setLines] = useState<LineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [openFac, setOpenFac] = useState(false);
  const [openLine, setOpenLine] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [facForm, setFacForm] = useState({
    code: "",
    name: "",
    city: "",
    address: "",
    productionAreaSqm: "5000",
    warehouseAreaSqm: "1500",
    productGroups: "",
    machinerySummary: "",
    monthlyCapacity: "800",
    capacityUnit: "Ton",
    shiftPattern: "2 Vardiya (16 Saat/Gün)",
  });

  const [lineForm, setLineForm] = useState({
    factoryId: "",
    lineCode: "",
    name: "",
    productGroup: "",
    machineryList: "",
    monthlyCapacity: "400",
    allocatedCapacity: "0",
    unit: "Ton",
    shifts: "2",
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/factories");
    if (res.ok) {
      const d = await res.json();
      setFactories(d.factories || []);
      setLines(d.lines || []);
      if (d.factories?.[0] && !lineForm.factoryId) {
        setLineForm((p) => ({ ...p, factoryId: d.factories[0].id }));
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createFactory(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/factories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "factory",
        ...facForm,
        productGroups: facForm.productGroups.split(",").map((s) => s.trim()).filter(Boolean),
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setOpenFac(false);
      setToast({ type: "success", text: "Yeni üretim tesisi başarıyla kaydedildi." });
      load();
    } else {
      setToast({ type: "error", text: d.error || "Tesis eklenemedi." });
    }
  }

  async function createLine(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/factories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "line", ...lineForm }),
    });
    const d = await res.json();
    if (res.ok) {
      setOpenLine(false);
      setToast({ type: "success", text: "Yeni üretim hattı eklendi." });
      load();
    } else {
      setToast({ type: "error", text: d.error || "Hat eklenemedi." });
    }
  }

  if (loading) return <LoadingPanel />;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Fabrikalarım & Üretim Hatları"
        subtitle="Çoklu tesis yönetimi, makine parkuru, vardiya düzeni ve bakım takvimi"
        actions={
          <>
            <button type="button" onClick={() => setOpenLine(true)} className={BTN_SECONDARY}>
              <Plus className="h-3.5 w-3.5" />
              Üretim Hattı Ekle
            </button>
            <button type="button" onClick={() => setOpenFac(true)} className={BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />
              Yeni Tesis Ekle
            </button>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-2 mb-6">
        {factories.map((f) => {
          const fLines = lines.filter((l) => l.factoryId === f.id);
          return (
            <div
              key={f.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs flex flex-col"
            >
              <div className="relative h-44 bg-[#0B1F3A]">
                <img
                  src={f.imageUrl || "/images/factory-kocaeli.png"}
                  alt={f.name}
                  className="h-full w-full object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A]/90 via-[#0B1F3A]/30 to-transparent" />
                <div className="absolute top-3 right-3">
                  <StatusBadge status={f.maintenanceStatus} size="xs" />
                </div>
                <div className="absolute bottom-3 left-4 right-4 text-white">
                  <div className="font-mono text-[11px] text-[#BFC5CE]">{f.code}</div>
                  <h3 className="text-lg font-bold leading-tight">{f.name}</h3>
                  <div className="mt-0.5 flex items-center gap-1 text-xs text-[#BFC5CE]">
                    <MapPin className="h-3.5 w-3.5" />
                    {f.city}, {f.country}
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-4 flex-1">
                <p className="text-xs text-[#526071]">{f.address}</p>

                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-lg bg-[#F5F7FA] p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-[#526071]">Aylık Kap.</div>
                    <div className="mt-0.5 text-sm font-bold tabular-nums text-[#0B1F3A]">
                      {formatNumber(f.monthlyCapacity)} {f.capacityUnit}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F5F7FA] p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-[#526071]">Doluluk</div>
                    <div className="mt-0.5 text-sm font-bold tabular-nums text-[#1F5EFF]">
                      %{f.currentUtilizationPct}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F5F7FA] p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-[#526071]">Alan (m²)</div>
                    <div className="mt-0.5 text-sm font-bold tabular-nums text-[#0B1F3A]">
                      {formatNumber(f.productionAreaSqm)}
                    </div>
                  </div>
                </div>

                <div className="text-xs space-y-1.5">
                  <div>
                    <strong className="text-[#0B1F3A]">Vardiya:</strong>{" "}
                    <span className="text-[#526071]">{f.shiftPattern} ({f.workingDaysPerWeek} gün/hafta)</span>
                  </div>
                  {f.machinerySummary && (
                    <div>
                      <strong className="text-[#0B1F3A]">Makine Parkuru:</strong>{" "}
                      <span className="text-[#526071]">{f.machinerySummary}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(f.productGroups || []).map((g) => (
                      <span key={g} className="rounded-md bg-[#EBF2FF] px-2 py-0.5 text-[11px] font-medium text-[#1749CC]">
                        {g}
                      </span>
                    ))}
                  </div>
                </div>

                {f.nextMaintenanceDate && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] text-[#526071]">
                    <Wrench className="h-3.5 w-3.5 text-slate-500" />
                    Planlı bakım tarihi: <strong className="text-[#0B1F3A]">{f.nextMaintenanceDate}</strong>
                    <span className="ml-auto flex items-center gap-1"><Factory className="h-3.5 w-3.5" />{fLines.length} hat</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Card title="Üretim Hatları Envanteri" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
              <tr>
                <th className="px-5 py-3">Hat Kodu</th>
                <th className="px-4 py-3">Hat Adı</th>
                <th className="px-4 py-3">Ürün Grubu</th>
                <th className="px-4 py-3 text-right">Aylık Kapasite</th>
                <th className="px-4 py-3 text-right">Tahsis Edilen</th>
                <th className="px-4 py-3 text-center">Vardiya</th>
                <th className="px-5 py-3">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((l) => {
                const pct = l.monthlyCapacity > 0 ? Math.round((l.allocatedCapacity / l.monthlyCapacity) * 100) : 0;
                return (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono font-bold text-[#0B1F3A]">{l.lineCode}</td>
                    <td className="px-4 py-3 font-semibold text-[#0B1F3A]">{l.name}</td>
                    <td className="px-4 py-3 text-[#526071]">{l.productGroup}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatNumber(l.monthlyCapacity)} {l.unit}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      {formatNumber(l.allocatedCapacity)} {l.unit}{" "}
                      <span className={pct >= 85 ? "text-red-600" : "text-[#00A86B]"}>(%{pct})</span>
                    </td>
                    <td className="px-4 py-3 text-center">{l.shifts}</td>
                    <td className="px-5 py-3"><StatusBadge status={l.status} size="xs" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={openFac} onClose={() => setOpenFac(false)} title="Yeni Üretim Tesisi Ekle">
        <form onSubmit={createFactory} className="grid gap-3.5 sm:grid-cols-2">
          <div><label className={LABEL_CLS}>Tesis Kodu *</label><input required className={INPUT_CLS} value={facForm.code} onChange={(e) => setFacForm({ ...facForm, code: e.target.value })} placeholder="TES-KOC-03" /></div>
          <div><label className={LABEL_CLS}>Şehir *</label><input required className={INPUT_CLS} value={facForm.city} onChange={(e) => setFacForm({ ...facForm, city: e.target.value })} placeholder="Kocaeli" /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Tesis Adı *</label><input required className={INPUT_CLS} value={facForm.name} onChange={(e) => setFacForm({ ...facForm, name: e.target.value })} placeholder="Çayırova Ek Üretim Tesisi" /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Açık Adres *</label><input required className={INPUT_CLS} value={facForm.address} onChange={(e) => setFacForm({ ...facForm, address: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Üretim Alanı (m²)</label><input type="number" className={INPUT_CLS} value={facForm.productionAreaSqm} onChange={(e) => setFacForm({ ...facForm, productionAreaSqm: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Aylık Kapasite (Ton)</label><input type="number" className={INPUT_CLS} value={facForm.monthlyCapacity} onChange={(e) => setFacForm({ ...facForm, monthlyCapacity: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Ürün Grupları (virgülle)</label><input className={INPUT_CLS} value={facForm.productGroups} onChange={(e) => setFacForm({ ...facForm, productGroups: e.target.value })} placeholder="Galvanizli Tel, Profil" /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Makine Parkuru Özeti</label><textarea rows={2} className={INPUT_CLS} value={facForm.machinerySummary} onChange={(e) => setFacForm({ ...facForm, machinerySummary: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenFac(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Tesisi Kaydet</button>
          </div>
        </form>
      </Modal>

      <Modal open={openLine} onClose={() => setOpenLine(false)} title="Yeni Üretim Hattı Ekle">
        <form onSubmit={createLine} className="grid gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={LABEL_CLS}>Bağlı Fabrika *</label>
            <select required className={INPUT_CLS} value={lineForm.factoryId} onChange={(e) => setLineForm({ ...lineForm, factoryId: e.target.value })}>
              {factories.map((f) => <option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}
            </select>
          </div>
          <div><label className={LABEL_CLS}>Hat Kodu *</label><input required className={INPUT_CLS} value={lineForm.lineCode} onChange={(e) => setLineForm({ ...lineForm, lineCode: e.target.value })} placeholder="GLV-H3" /></div>
          <div><label className={LABEL_CLS}>Vardiya Sayısı</label><input type="number" min={1} max={4} className={INPUT_CLS} value={lineForm.shifts} onChange={(e) => setLineForm({ ...lineForm, shifts: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Hat Adı *</label><input required className={INPUT_CLS} value={lineForm.name} onChange={(e) => setLineForm({ ...lineForm, name: e.target.value })} placeholder="Elektro Galvaniz Hattı #3" /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Ürün Grubu *</label><input required className={INPUT_CLS} value={lineForm.productGroup} onChange={(e) => setLineForm({ ...lineForm, productGroup: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Aylık Kapasite *</label><input type="number" required className={INPUT_CLS} value={lineForm.monthlyCapacity} onChange={(e) => setLineForm({ ...lineForm, monthlyCapacity: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Mevcut Tahsis</label><input type="number" className={INPUT_CLS} value={lineForm.allocatedCapacity} onChange={(e) => setLineForm({ ...lineForm, allocatedCapacity: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenLine(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Hattı Kaydet</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
