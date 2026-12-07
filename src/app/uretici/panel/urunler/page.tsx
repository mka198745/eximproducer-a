"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Download, Edit3, History, Plus } from "lucide-react";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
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

interface ProductItem {
  id: string;
  code: string;
  name: string;
  categoryCode: string;
  categoryNameTr: string;
  subCategory: string;
  description: string;
  specifications: Record<string, string>;
  hsCode: string;
  gtipCode: string;
  originCountry: string;
  brand: string;
  model: string;
  productionStandard: string;
  qualityStandard: string;
  packagingType: string;
  unit: string;
  moq: number;
  monthlyCapacity: number;
  annualCapacity: number;
  leadTimeDays: number;
  sampleLeadTimeDays: number;
  imageUrl: string;
  hasTds: boolean;
  hasCoa: boolean;
  hasSds: boolean;
  requiredCertificates: string[];
  status: string;
  currentVersion: number;
  versions: { id: string; versionNo: number; changeSummary: string; createdBy: string; snapshot: Record<string, unknown> }[];
}

export default function UrunlerPage() {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [categories, setCategories] = useState<{ code: string; nameTr: string; subCategories: string[] }[]>([]);
  const [catFilter, setCatFilter] = useState("tumu");
  const [loading, setLoading] = useState(true);
  const [openModal, setOpenModal] = useState(false);
  const [editing, setEditing] = useState<ProductItem | null>(null);
  const [verProduct, setVerProduct] = useState<ProductItem | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [form, setForm] = useState({
    code: "",
    name: "",
    categoryCode: "galvanizli_tel",
    categoryNameTr: "Galvanizli Tel",
    subCategory: "",
    hsCode: "7217.20",
    gtipCode: "",
    productionStandard: "EN 10244-2",
    qualityStandard: "ISO 9001:2015",
    packagingType: "ISPM-15 Palet / Kangal",
    unit: "Ton",
    moq: "24",
    monthlyCapacity: "500",
    leadTimeDays: "21",
    sampleLeadTimeDays: "7",
    description: "",
    specsText: "Çap: 2.50 mm\nKaplama: 240 g/m²",
    changeSummary: "",
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/products");
    if (res.ok) {
      const d = await res.json();
      setProducts(d.products || []);
      setCategories(d.categories || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  function parseSpecs(text: string): Record<string, string> {
    const obj: Record<string, string> = {};
    for (const line of text.split("\n")) {
      const idx = line.indexOf(":");
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k && v) obj[k] = v;
      }
    }
    return obj;
  }

  async function submitProduct(e: React.FormEvent) {
    e.preventDefault();
    const specifications = parseSpecs(form.specsText);
    const payload = {
      ...(editing ? { id: editing.id, changeSummary: form.changeSummary } : {}),
      code: form.code,
      name: form.name,
      categoryCode: form.categoryCode,
      categoryNameTr: form.categoryNameTr,
      subCategory: form.subCategory,
      hsCode: form.hsCode,
      gtipCode: form.gtipCode,
      productionStandard: form.productionStandard,
      qualityStandard: form.qualityStandard,
      packagingType: form.packagingType,
      unit: form.unit,
      moq: Number(form.moq),
      monthlyCapacity: Number(form.monthlyCapacity),
      leadTimeDays: Number(form.leadTimeDays),
      sampleLeadTimeDays: Number(form.sampleLeadTimeDays),
      description: form.description,
      specifications,
    };

    const res = await authFetch("/api/manufacturer/products", {
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenModal(false);
      setEditing(null);
      setToast({
        type: "success",
        text: editing
          ? `Ürün v${out.versionNo} olarak güncellendi. Devam eden siparişlerdeki onaylı spesifikasyonlar korundu.`
          : "Yeni ürün kataloğunuza v1 olarak eklendi.",
      });
      load();
    } else {
      setToast({ type: "error", text: out.error || "İşlem başarısız." });
    }
  }

  function startEdit(p: ProductItem) {
    setEditing(p);
    setForm({
      code: p.code,
      name: p.name,
      categoryCode: p.categoryCode,
      categoryNameTr: p.categoryNameTr,
      subCategory: p.subCategory || "",
      hsCode: p.hsCode,
      gtipCode: p.gtipCode || "",
      productionStandard: p.productionStandard || "",
      qualityStandard: p.qualityStandard || "",
      packagingType: p.packagingType || "",
      unit: p.unit,
      moq: String(p.moq),
      monthlyCapacity: String(p.monthlyCapacity),
      leadTimeDays: String(p.leadTimeDays),
      sampleLeadTimeDays: String(p.sampleLeadTimeDays),
      description: p.description || "",
      specsText: Object.entries(p.specifications || {})
        .map(([k, v]) => `${k}: ${v}`)
        .join("\n"),
      changeSummary: "",
    });
    setOpenModal(true);
  }

  if (loading) return <LoadingPanel />;

  const visible = catFilter === "tumu" ? products : products.filter((p) => p.categoryCode === catFilter);

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Ürün Kataloğum"
        subtitle="HS/GTİP kodları, teknik spesifikasyonlar, MOQ ve versiyon korumalı ürün kartları (aktif sipariş spesifikasyonları geriye dönük değişmez)"
        actions={
          <>
            <AuthDownloadLink href="/api/manufacturer/reports/urunler" className={BTN_SECONDARY}>
              <Download className="h-3.5 w-3.5" />
              CSV Dışa Aktar
            </AuthDownloadLink>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setOpenModal(true);
              }}
              className={BTN_PRIMARY}
            >
              <Plus className="h-3.5 w-3.5" />
              Yeni Ürün Ekle
            </button>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setCatFilter("tumu")}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
            catFilter === "tumu" ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"
          }`}
        >
          Tümü ({products.length})
        </button>
        {categories
          .filter((c) => products.some((p) => p.categoryCode === c.code))
          .map((c) => (
            <button
              key={c.code}
              type="button"
              onClick={() => setCatFilter(c.code)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                catFilter === c.code ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"
              }`}
            >
              {c.nameTr}
            </button>
          ))}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {visible.map((p) => (
          <div key={p.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs flex flex-col">
            <div className="flex flex-col sm:flex-row border-b border-slate-100">
              <div className="h-40 sm:h-auto sm:w-44 shrink-0 bg-[#F5F7FA] relative">
                <img
                  src={p.imageUrl || "/images/product-steel-wire.png"}
                  alt={p.name}
                  className="h-full w-full object-cover"
                />
                <span className="absolute top-2 left-2 rounded bg-[#0B1F3A]/85 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                  v{p.currentVersion}
                </span>
              </div>
              <div className="p-4 flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] font-bold text-[#1F5EFF]">{p.code} · HS {p.hsCode}</div>
                    <h3 className="mt-0.5 text-sm font-bold text-[#0B1F3A] leading-snug">{p.name}</h3>
                    <div className="text-[11px] text-[#526071] mt-0.5">{p.categoryNameTr} {p.subCategory ? `· ${p.subCategory}` : ""} · Menşe: {p.originCountry}</div>
                  </div>
                  <StatusBadge status={p.status} size="xs" />
                </div>

                {p.status === "sertifika_askida" && (
                  <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-red-50 border border-red-200 px-2.5 py-1.5 text-[11px] font-medium text-red-700">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Zorunlu sertifika süresi dolduğu için yalnızca bu ürün askıda.
                  </div>
                )}

                <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                  <div className="rounded bg-[#F5F7FA] px-2 py-1.5">
                    <div className="text-[10px] text-[#526071]">MOQ</div>
                    <div className="font-bold tabular-nums text-[#0B1F3A]">{formatNumber(p.moq)} {p.unit}</div>
                  </div>
                  <div className="rounded bg-[#F5F7FA] px-2 py-1.5">
                    <div className="text-[10px] text-[#526071]">Aylık Kap.</div>
                    <div className="font-bold tabular-nums text-[#0B1F3A]">{formatNumber(p.monthlyCapacity)} {p.unit}</div>
                  </div>
                  <div className="rounded bg-[#F5F7FA] px-2 py-1.5">
                    <div className="text-[10px] text-[#526071]">Termin</div>
                    <div className="font-bold tabular-nums text-[#0B1F3A]">{p.leadTimeDays} gün</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 flex-1 flex flex-col justify-between gap-3 text-xs">
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                {Object.entries(p.specifications || {}).slice(0, 4).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2 border-b border-slate-50 py-1">
                    <span className="text-[#526071] truncate">{k}:</span>
                    <span className="font-semibold text-[#0B1F3A] text-right truncate">{v}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5 text-[10px] font-bold">
                  <span className={`rounded px-1.5 py-0.5 ${p.hasTds ? "bg-[#E6F7F0] text-[#007A4D]" : "bg-slate-100 text-slate-400"}`}>TDS</span>
                  <span className={`rounded px-1.5 py-0.5 ${p.hasCoa ? "bg-[#E6F7F0] text-[#007A4D]" : "bg-slate-100 text-slate-400"}`}>COA</span>
                  <span className={`rounded px-1.5 py-0.5 ${p.hasSds ? "bg-[#E6F7F0] text-[#007A4D]" : "bg-slate-100 text-slate-400"}`}>SDS</span>
                  <span className="text-[#526071] font-normal ml-1">Numune: {p.sampleLeadTimeDays}g</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setVerProduct(p)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#526071] hover:text-[#0B1F3A] cursor-pointer"
                  >
                    <History className="h-3 w-3" />Versiyonlar ({p.versions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    className="inline-flex items-center gap-1 rounded-md bg-[#EBF2FF] px-2.5 py-1 text-[11px] font-semibold text-[#1749CC] hover:bg-[#1F5EFF] hover:text-white cursor-pointer"
                  >
                    <Edit3 className="h-3 w-3" />Yeni Versiyon
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={openModal}
        onClose={() => setOpenModal(false)}
        wide
        title={editing ? `Ürün Güncelle & Yeni Versiyon (v${editing.currentVersion + 1})` : "Yeni Ürün Kartı Oluştur"}
        subtitle="Teknik değişiklikler yeni versiyon olarak saklanır; aktif EXM-PO siparişlerinin kilitli spesifikasyonu etkilenmez."
      >
        <form onSubmit={submitProduct} className="grid gap-3.5 sm:grid-cols-2">
          <div><label className={LABEL_CLS}>Ürün Kodu *</label><input required className={INPUT_CLS} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="AC-GLV-400" /></div>
          <div>
            <label className={LABEL_CLS}>Kategori *</label>
            <select
              className={INPUT_CLS}
              value={form.categoryCode}
              onChange={(e) => {
                const c = categories.find((x) => x.code === e.target.value);
                setForm({ ...form, categoryCode: e.target.value, categoryNameTr: c?.nameTr || e.target.value });
              }}
            >
              {categories.map((c) => <option key={c.code} value={c.code}>{c.nameTr}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Ürün Adı *</label><input required className={INPUT_CLS} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>HS Code *</label><input required className={INPUT_CLS} value={form.hsCode} onChange={(e) => setForm({ ...form, hsCode: e.target.value })} placeholder="7217.20" /></div>
          <div><label className={LABEL_CLS}>GTİP Kodu</label><input className={INPUT_CLS} value={form.gtipCode} onChange={(e) => setForm({ ...form, gtipCode: e.target.value })} placeholder="7217.20.30.00.00" /></div>
          <div><label className={LABEL_CLS}>Üretim Standardı</label><input className={INPUT_CLS} value={form.productionStandard} onChange={(e) => setForm({ ...form, productionStandard: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Ambalaj Türü</label><input className={INPUT_CLS} value={form.packagingType} onChange={(e) => setForm({ ...form, packagingType: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>MOQ *</label><input type="number" required className={INPUT_CLS} value={form.moq} onChange={(e) => setForm({ ...form, moq: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Birim</label><input className={INPUT_CLS} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Aylık Kapasite</label><input type="number" className={INPUT_CLS} value={form.monthlyCapacity} onChange={(e) => setForm({ ...form, monthlyCapacity: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Ortalama Üretim Süresi (Gün)</label><input type="number" className={INPUT_CLS} value={form.leadTimeDays} onChange={(e) => setForm({ ...form, leadTimeDays: e.target.value })} /></div>
          <div className="sm:col-span-2">
            <label className={LABEL_CLS}>Teknik Özellikler (Her satır: Özellik: Değer)</label>
            <textarea rows={3} className={`${INPUT_CLS} font-mono text-xs`} value={form.specsText} onChange={(e) => setForm({ ...form, specsText: e.target.value })} />
          </div>
          {editing && (
            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>Versiyon Değişiklik Özeti *</label>
              <input required className={INPUT_CLS} value={form.changeSummary} onChange={(e) => setForm({ ...form, changeSummary: e.target.value })} placeholder="Örn. Çinko kaplama toleransı güncellendi" />
            </div>
          )}
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenModal(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>{editing ? "Yeni Versiyon Kaydet" : "Ürünü Oluştur"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(verProduct)} onClose={() => setVerProduct(null)} title={`Ürün Versiyon Tarihçesi: ${verProduct?.code ?? ""}`}>
        <div className="space-y-3 text-xs">
          {verProduct?.versions.map((v) => (
            <div key={v.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between font-bold text-[#0B1F3A]">
                <span>Versiyon v{v.versionNo}</span>
                <span className="text-[11px] font-normal text-[#526071]">{v.createdBy}</span>
              </div>
              <p className="mt-1 text-[#172033]">{v.changeSummary}</p>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
