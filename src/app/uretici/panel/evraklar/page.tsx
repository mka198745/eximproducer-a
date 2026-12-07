"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileCheck2, Plus, ScanText, Upload } from "lucide-react";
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
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

interface OrderDoc {
  id: string;
  orderId: string;
  poNumber: string;
  docType: string;
  isMandatory: boolean;
  status: string;
  documentNo: string;
  documentDate: string | null;
  versionNo: number;
  fileId: string | null;
  fileName: string;
  ocrExtractedData: Record<string, string> | null;
  ocrHumanVerified: boolean;
  ocrVerifiedBy: string | null;
  revisionNote: string;
  dueDate: string | null;
}

const DOC_TYPES = [
  "Commercial Invoice",
  "Packing List",
  "Certificate of Origin",
  "Certificate of Analysis",
  "Certificate of Conformity",
  "Fumigation Certificate",
  "Phytosanitary Certificate",
  "Health Certificate",
  "Product Test Report",
  "Teknik Şartname",
  "Ürün Kalite Raporu",
];

export default function EvraklarPage() {
  const [docs, setDocs] = useState<OrderDoc[]>([]);
  const [orders, setOrders] = useState<{ id: string; poNumber: string; productName: string }[]>([]);
  const [poFilter, setPoFilter] = useState("tumu");
  const [loading, setLoading] = useState(true);
  const [uploadTarget, setUploadTarget] = useState<OrderDoc | null>(null);
  const [openNew, setOpenNew] = useState(false);
  const [ocrDoc, setOcrDoc] = useState<OrderDoc | null>(null);
  const [fileObj, setFileObj] = useState<File | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [form, setForm] = useState({
    orderId: "",
    docType: "Certificate of Origin",
    documentNo: "",
    documentDate: new Date().toISOString().slice(0, 10),
    isMandatory: true,
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/orders");
    if (res.ok) {
      const d = await res.json();
      setDocs(d.orderDocuments || []);
      setOrders(d.orders || []);
      if (d.orders?.[0] && !form.orderId) setForm((p) => ({ ...p, orderId: d.orders[0].id }));
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitUpload(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    if (uploadTarget) {
      fd.append("docId", uploadTarget.id);
      fd.append("orderId", uploadTarget.orderId);
      fd.append("docType", uploadTarget.docType);
    } else {
      fd.append("orderId", form.orderId);
      fd.append("docType", form.docType);
      fd.append("isMandatory", String(form.isMandatory));
    }
    fd.append("documentNo", form.documentNo);
    fd.append("documentDate", form.documentDate);
    if (fileObj) fd.append("file", fileObj);

    const res = await authFetch("/api/manufacturer/orders", { method: "POST", body: fd });
    const out = await res.json();
    if (res.ok) {
      setUploadTarget(null);
      setOpenNew(false);
      setFileObj(null);
      setToast({
        type: "success",
        text: "Evrak yüklendi ve OCR taslak alanları çıkarıldı. Lütfen insan doğrulamasını tamamlayın.",
      });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Yükleme hatası." });
    }
  }

  async function verifyOcr(doc: OrderDoc) {
    const res = await authFetch("/api/manufacturer/orders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "verify_ocr", docId: doc.id, documentNo: doc.documentNo }),
    });
    if (res.ok) {
      setOcrDoc(null);
      setToast({ type: "success", text: `${doc.docType} OCR alanları insan tarafından doğrulandı ve denetim loguna işlendi.` });
      load();
    }
  }

  if (loading) return <LoadingPanel />;

  const visible = poFilter === "tumu" ? docs : docs.filter((d) => d.poNumber === poFilter);
  const missingCount = docs.filter((d) => d.isMandatory && (d.status === "bekliyor" || d.status === "revizyon_istendi")).length;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Sipariş Evrak Yönetimi"
        subtitle="Sipariş bazında zorunlu ihracat belgeleri, versiyon koruması ve insan doğrulamalı OCR ön kontrolü"
        actions={
          <>
            <AuthDownloadLink href="/api/manufacturer/reports/evraklar" className={BTN_SECONDARY}>
              <Download className="h-3.5 w-3.5" />CSV Rapor
            </AuthDownloadLink>
            <button type="button" onClick={() => { setUploadTarget(null); setOpenNew(true); }} className={BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />Yeni Evrak Ekle
            </button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setPoFilter("tumu")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${poFilter === "tumu" ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"}`}
          >
            Tüm Siparişler ({docs.length})
          </button>
          {Array.from(new Set(docs.map((d) => d.poNumber))).map((po) => (
            <button
              key={po}
              type="button"
              onClick={() => setPoFilter(po)}
              className={`rounded-lg px-3 py-1.5 font-mono text-xs font-semibold cursor-pointer ${poFilter === po ? "bg-[#1F5EFF] text-white" : "border border-slate-200 bg-white text-[#526071]"}`}
            >
              {po}
            </button>
          ))}
        </div>
        {missingCount > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-800">
            <AlertCircle className="h-3.5 w-3.5" />{missingCount} zorunlu evrak eksik / revizyonda
          </span>
        )}
      </div>

      <Card noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
              <tr>
                <th className="px-5 py-3">EXM-PO & Belge Türü</th>
                <th className="px-4 py-3">Belge No / Tarih</th>
                <th className="px-3 py-3 text-center">Ver.</th>
                <th className="px-4 py-3">OCR İnsan Doğrulaması</th>
                <th className="px-4 py-3">Durum</th>
                <th className="px-5 py-3 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2">
                      <FileCheck2 className="h-4 w-4 text-[#1F5EFF] shrink-0" />
                      <div>
                        <div className="font-semibold text-[#0B1F3A]">
                          {d.docType}{" "}
                          {d.isMandatory && <span className="text-[10px] font-bold text-red-600">*Zorunlu</span>}
                        </div>
                        <div className="font-mono text-[11px] text-[#526071]">{d.poNumber} {d.dueDate ? `· Son: ${d.dueDate}` : ""}</div>
                      </div>
                    </div>
                    {d.revisionNote && (
                      <div className="mt-1.5 rounded bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] text-amber-900">
                        <strong>Revizyon Talebi:</strong> {d.revisionNote}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-mono text-[#0B1F3A]">{d.documentNo || "—"}</div>
                    <div className="text-[10px] text-[#526071]">{d.documentDate || ""}</div>
                  </td>
                  <td className="px-3 py-3.5 text-center font-mono">v{d.versionNo}</td>
                  <td className="px-4 py-3.5">
                    {d.ocrExtractedData ? (
                      d.ocrHumanVerified ? (
                        <button type="button" onClick={() => setOcrDoc(d)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#00A86B] hover:underline cursor-pointer">
                          <CheckCircle2 className="h-3.5 w-3.5" />Doğrulandı ({d.ocrVerifiedBy})
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setOcrDoc(d)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                        >
                          <ScanText className="h-3 w-3" />OCR Doğrula
                        </button>
                      )
                    ) : (
                      <span className="text-[11px] text-slate-400">Belge bekleniyor</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5"><StatusBadge status={d.status} size="xs" /></td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1.5">
                    {d.fileId && (
                      <AuthDownloadLink href={`/api/manufacturer/documents/${d.fileId}/download`} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-[#0B1F3A] hover:bg-slate-100">
                        <Download className="h-3 w-3" />
                      </AuthDownloadLink>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setUploadTarget(d);
                        setForm((p) => ({ ...p, documentNo: d.documentNo || "", documentDate: d.documentDate || p.documentDate }));
                        setOpenNew(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-[#1F5EFF] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1749CC] cursor-pointer"
                    >
                      <Upload className="h-3 w-3" />{d.status === "bekliyor" ? "Yükle" : "Yeni Ver."}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={openNew} onClose={() => { setOpenNew(false); setUploadTarget(null); }} title={uploadTarget ? `${uploadTarget.poNumber} — ${uploadTarget.docType} Yükle` : "Yeni Sipariş Evrakı Ekle"}>
        <form onSubmit={submitUpload} className="space-y-3.5">
          {!uploadTarget && (
            <>
              <div>
                <label className={LABEL_CLS}>Sipariş (EXM-PO) *</label>
                <select required className={INPUT_CLS} value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })}>
                  {orders.map((o) => <option key={o.id} value={o.id}>{o.poNumber} — {o.productName}</option>)}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Belge Türü *</label>
                <select className={INPUT_CLS} value={form.docType} onChange={(e) => setForm({ ...form, docType: e.target.value })}>
                  {DOC_TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><label className={LABEL_CLS}>Belge Numarası</label><input className={INPUT_CLS} value={form.documentNo} onChange={(e) => setForm({ ...form, documentNo: e.target.value })} placeholder="CO-2025-..." /></div>
            <div><label className={LABEL_CLS}>Belge Tarihi</label><input type="date" className={INPUT_CLS} value={form.documentDate} onChange={(e) => setForm({ ...form, documentDate: e.target.value })} /></div>
          </div>
          <div>
            <label className={LABEL_CLS}>Dosya (PDF, PNG, JPG, TXT, XLSX, DOCX)</label>
            <input type="file" onChange={(e) => setFileObj(e.target.files?.[0] ?? null)} className="block w-full rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs file:mr-3 file:rounded file:border-0 file:bg-[#0B1F3A] file:px-3 file:py-1 file:text-white" />
          </div>
          <p className="text-[11px] text-[#526071]">
            Not: Yükleme sonrası OCR ile çıkarılan alanlar insan doğrulaması yapılana kadar <strong>kesin kabul edilmez</strong>.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenNew(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Yükle & OCR Çıkar</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(ocrDoc)} onClose={() => setOcrDoc(null)} title={`OCR Alan Doğrulaması: ${ocrDoc?.docType ?? ""}`} subtitle="OCR ile çıkarılan bilgiler yetkili kullanıcı doğrulaması olmadan kesin kabul edilmez.">
        {ocrDoc?.ocrExtractedData && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-4 space-y-2">
              {Object.entries(ocrDoc.ocrExtractedData).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-slate-200/70 pb-1.5 last:border-0 last:pb-0">
                  <span className="text-[#526071] font-medium">{k}</span>
                  <span className="font-mono font-bold text-[#0B1F3A]">{v}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOcrDoc(null)} className={BTN_SECONDARY}>Kapat</button>
              {!ocrDoc.ocrHumanVerified && (
                <button type="button" onClick={() => verifyOcr(ocrDoc)} className={BTN_PRIMARY}>
                  <CheckCircle2 className="h-3.5 w-3.5" />Alanları İnsan Olarak Doğrula
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
