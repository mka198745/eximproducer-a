"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Download, FileBadge, History, Lock, RefreshCw, Upload } from "lucide-react";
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
import { authFetch } from "@/lib/client-auth";
import { AuthDownloadLink } from "@/components/ui/AuthDownloadLink";

interface DocItem {
  id: string;
  scope: string;
  categoryCode: string;
  categoryNameTr: string;
  title: string;
  documentNo: string;
  issuer: string;
  issueDate: string | null;
  expiryDate: string | null;
  daysRemaining: number | null;
  expiryAlert: "suresi_doldu" | "kritik_30" | "uyari_60" | "gecerli" | "suresiz";
  status: string;
  isMandatory: boolean;
  mandatoryForProductIds: string[] | null;
  currentVersion: number;
  fileId: string | null;
  fileName: string | null;
  fileSizeBytes: number | null;
  renewalRequested: boolean;
  verificationNote: string;
  versions: { id: string; versionNo: number; fileName: string; changeNote: string; uploadedBy: string; createdAt: string }[];
}

export default function BelgelerPage() {
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [summary, setSummary] = useState({ total: 0, approved: 0, expired: 0, critical30: 0, warning60: 0 });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"tumu" | "firma" | "sertifika" | "urun">("tumu");
  const [openUpload, setOpenUpload] = useState(false);
  const [renewDoc, setRenewDoc] = useState<DocItem | null>(null);
  const [historyDoc, setHistoryDoc] = useState<DocItem | null>(null);
  const [fileObj, setFileObj] = useState<File | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [cert, setCert] = useState<{
    scope: { categoryCode: string; label: string; required: boolean; satisfied: boolean; validCount: number }[];
    summary: { complianceOk: boolean; missingRequired: string[]; expiringSoon: number; expired: number };
    renewalQueue: { id: string; title: string; expiryDate: string | null; daysRemaining: number | null }[];
  } | null>(null);

  const [form, setForm] = useState({
    title: "",
    scope: "sertifika",
    categoryCode: "iso_sertifika",
    categoryNameTr: "ISO Sertifikaları",
    documentNo: "",
    issuer: "",
    issueDate: new Date().toISOString().slice(0, 10),
    expiryDate: "",
    isMandatory: true,
    changeNote: "Yeni versiyon yenileme yüklemesi",
  });

  async function load() {
    setLoading(true);
    const [res, certRes] = await Promise.all([
      authFetch("/api/manufacturer/documents"),
      authFetch("/api/manufacturer/certificates"),
    ]);
    if (res.ok) {
      const d = await res.json();
      setDocs(d.documents || []);
      setSummary(d.summary || summary);
    }
    if (certRes.ok) setCert(await certRes.json());
    setLoading(false);
  }

  async function requestRenewal(documentId: string) {
    const res = await authFetch("/api/manufacturer/certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request_renewal", documentId }),
    });
    const out = await res.json().catch(() => ({}));
    if (res.ok) {
      setToast({ type: "success", text: "Yenileme talebi açıldı ve denetim loguna işlendi." });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Yenileme talebi açılamadı." });
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitUpload(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    if (renewDoc) {
      fd.append("existingDocId", renewDoc.id);
      fd.append("documentNo", form.documentNo || renewDoc.documentNo);
      fd.append("expiryDate", form.expiryDate);
      fd.append("changeNote", form.changeNote);
      fd.append("scope", renewDoc.scope);
    } else {
      fd.append("title", form.title);
      fd.append("scope", form.scope);
      fd.append("categoryCode", form.categoryCode);
      fd.append("categoryNameTr", form.categoryNameTr);
      fd.append("documentNo", form.documentNo);
      fd.append("issuer", form.issuer);
      fd.append("issueDate", form.issueDate);
      fd.append("expiryDate", form.expiryDate);
      fd.append("isMandatory", String(form.isMandatory));
    }
    if (fileObj) fd.append("file", fileObj);

    const res = await authFetch("/api/manufacturer/documents", { method: "POST", body: fd });
    const out = await res.json();
    if (res.ok) {
      setOpenUpload(false);
      setRenewDoc(null);
      setFileObj(null);
      setToast({
        type: "success",
        text: renewDoc
          ? `Belge v${out.versionNo} olarak özel kasaya yüklendi ve önceki versiyon korundu.`
          : "Belge özel (public dışı) depolama kasasına güvenli şekilde yüklendi.",
      });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Yükleme hatası." });
    }
  }

  if (loading) return <LoadingPanel />;

  const visible = filter === "tumu" ? docs : docs.filter((d) => d.scope === filter);

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Belgelerim & Sertifika Kasası"
        subtitle="Yasal belgeler, ISO/sektörel sertifikalar, 60/30 gün otomatik geçerlilik takibi ve versiyon geçmişi"
        actions={
          <>
            <AuthDownloadLink href="/api/manufacturer/reports/sertifikalar" className={BTN_SECONDARY}>
              <Download className="h-3.5 w-3.5" />
              CSV Dışa Aktar
            </AuthDownloadLink>
            <button
              type="button"
              onClick={() => {
                setRenewDoc(null);
                setOpenUpload(true);
              }}
              className={BTN_PRIMARY}
            >
              <Upload className="h-3.5 w-3.5" />
              Yeni Belge Yükle
            </button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <KpiCard label="Toplam Belge" value={summary.total} subtext={`${summary.approved} onaylı`} icon={<FileBadge className="h-4 w-4" />} tone="blue" />
        <KpiCard label="Süresi Dolan" value={summary.expired} subtext="Yalnız bağlı ürün askıda" icon={<AlertTriangle className="h-4 w-4" />} tone={summary.expired > 0 ? "red" : "green"} />
        <KpiCard label="Kritik (≤30 Gün)" value={summary.critical30} subtext="Acil yenileme gerekli" icon={<RefreshCw className="h-4 w-4" />} tone={summary.critical30 > 0 ? "red" : "slate"} />
        <KpiCard label="Uyarı (31-60 Gün)" value={summary.warning60} subtext="Yenileme planlayın" icon={<RefreshCw className="h-4 w-4" />} tone={summary.warning60 > 0 ? "amber" : "slate"} />
      </div>

      {cert && (
        <Card className="mb-4" title="Sertifika Uyum Kontrolü" subtitle="Asgari kapsam EXIMERA yapılandırmasına göre değerlendirilir; süresi dolan sertifikaya bağlı ürünler askıya alınır.">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              {cert.scope.map((sc) => (
                <div key={sc.categoryCode} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs">
                  <span className="font-semibold text-[#0B1F3A]">{sc.label}</span>
                  <span className={sc.satisfied ? "text-[#007A4D] font-bold" : "text-red-700 font-bold"}>
                    {sc.satisfied ? `Uygun · ${sc.validCount}` : "Eksik"}
                  </span>
                </div>
              ))}
              {!cert.summary.complianceOk && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-800">
                  Eksik zorunlu sertifika: {cert.summary.missingRequired.join(", ")}
                </div>
              )}
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#526071]">Yenileme kuyruğu</div>
              {cert.renewalQueue.length === 0 ? (
                <p className="mt-2 text-xs text-[#526071]">Yaklaşan vadesi olan sertifika yok.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {cert.renewalQueue.slice(0, 4).map((q) => (
                    <div key={q.id} className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-[11px]">
                      <div>
                        <div className="font-semibold text-[#0B1F3A]">{q.title}</div>
                        <div className="text-[#526071]">
                          {q.daysRemaining === null ? "Süresiz" : q.daysRemaining < 0 ? `${Math.abs(q.daysRemaining)} gün gecikmiş` : `${q.daysRemaining} gün kaldı`}
                        </div>
                      </div>
                      <button type="button" onClick={() => requestRenewal(q.id)} className="rounded border border-amber-300 bg-white px-2 py-1 text-[10px] font-bold text-amber-900 cursor-pointer">
                        Yenileme Talebi
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            ["tumu", "Tümü"],
            ["firma", "Firma Belgeleri"],
            ["sertifika", "Sertifikalar"],
            ["urun", "Ürün Belgeleri (TDS/SDS/COA)"],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k as typeof filter)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                filter === k ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[#526071]">
          <Lock className="h-3.5 w-3.5 text-[#00A86B]" />
          Dosyalar <code className="rounded bg-slate-200/70 px-1 py-0.5 text-[10px]">storage/manufacturer/organizations/&#123;orgId&#125;</code> altında izole saklanır.
        </div>
      </div>

      <Card noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
              <tr>
                <th className="px-5 py-3">Belge / Kategori</th>
                <th className="px-4 py-3">Belge No & Kurum</th>
                <th className="px-4 py-3">Geçerlilik & Takip</th>
                <th className="px-4 py-3 text-center">Ver.</th>
                <th className="px-4 py-3">Durum</th>
                <th className="px-5 py-3 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-[#0B1F3A]">{d.title}</div>
                    <div className="mt-0.5 text-[11px] text-[#526071]">
                      {d.categoryNameTr} {d.isMandatory ? "· Zorunlu" : ""}
                    </div>
                    {d.expiryAlert === "suresi_doldu" && d.mandatoryForProductIds && d.mandatoryForProductIds.length > 0 && (
                      <div className="mt-1 inline-flex items-center gap-1 rounded bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                        <AlertTriangle className="h-3 w-3" />
                        Yalnızca zorunlu bağlı {d.mandatoryForProductIds.length} ürün askıya alındı
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-mono text-[11px] text-[#0B1F3A]">{d.documentNo || "—"}</div>
                    <div className="text-[11px] text-[#526071]">{d.issuer || "—"}</div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="tabular-nums font-medium text-[#0B1F3A]">{d.expiryDate || "Süresiz"}</div>
                    {d.expiryAlert === "suresi_doldu" && (
                      <span className="text-[10px] font-bold text-red-600">
                        {d.daysRemaining !== null ? `${Math.abs(d.daysRemaining)} gün geçti` : "Süresi doldu"}
                      </span>
                    )}
                    {d.expiryAlert === "kritik_30" && (
                      <span className="text-[10px] font-bold text-red-600">Kritik: {d.daysRemaining} gün kaldı</span>
                    )}
                    {d.expiryAlert === "uyari_60" && (
                      <span className="text-[10px] font-bold text-amber-600">Uyarı: {d.daysRemaining} gün kaldı</span>
                    )}
                    {d.expiryAlert === "gecerli" && (
                      <span className="text-[10px] text-[#00A86B]">{d.daysRemaining} gün geçerli</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    <button
                      type="button"
                      onClick={() => setHistoryDoc(d)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 font-mono text-[11px] hover:bg-slate-100 cursor-pointer"
                    >
                      <History className="h-3 w-3" />v{d.currentVersion}
                    </button>
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={d.status} size="xs" />
                    {d.renewalRequested && (
                      <div className="mt-1 text-[10px] font-medium text-[#1F5EFF]">Yenileme talebi açık</div>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                    {d.fileId && (
                      <AuthDownloadLink
                        href={`/api/manufacturer/documents/${d.fileId}/download`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-[#0B1F3A] hover:bg-slate-100"
                      >
                        <Download className="h-3 w-3" />İndir
                      </AuthDownloadLink>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRenewDoc(d);
                        setForm((p) => ({ ...p, documentNo: d.documentNo, expiryDate: d.expiryDate || "" }));
                        setOpenUpload(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-[#EBF2FF] px-2 py-1 text-[11px] font-semibold text-[#1749CC] hover:bg-[#1F5EFF] hover:text-white cursor-pointer"
                    >
                      <Upload className="h-3 w-3" />Yeni Ver.
                    </button>
                    {(d.expiryAlert === "kritik_30" || d.expiryAlert === "uyari_60" || d.expiryAlert === "suresi_doldu") && !d.renewalRequested && (
                      <button
                        type="button"
                        onClick={() => requestRenewal(d.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 cursor-pointer"
                      >
                        Yenile
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={openUpload}
        onClose={() => {
          setOpenUpload(false);
          setRenewDoc(null);
        }}
        title={renewDoc ? `Yeni Versiyon Yükle: ${renewDoc.title}` : "Yeni Belge / Sertifika Yükle"}
        subtitle="PDF, PNG, JPG, TXT, CSV, XLSX veya DOCX (Maks. 10 MB · Özel izole depolama)"
      >
        <form onSubmit={submitUpload} className="space-y-3.5">
          {!renewDoc && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLS}>Kapsam</label>
                  <select className={INPUT_CLS} value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
                    <option value="firma">Firma Belgesi</option>
                    <option value="sertifika">Sertifika</option>
                    <option value="urun">Ürün Belgesi (TDS/COA/SDS)</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLS}>Kategori</label>
                  <select
                    className={INPUT_CLS}
                    value={form.categoryNameTr}
                    onChange={(e) => setForm({ ...form, categoryNameTr: e.target.value, categoryCode: e.target.value.toLowerCase().replace(/\s+/g, "_") })}
                  >
                    <option>Ticaret Sicil Belgesi</option>
                    <option>Vergi Belgesi</option>
                    <option>Faaliyet Belgesi</option>
                    <option>İmza Yetki Belgesi</option>
                    <option>Kapasite Raporu</option>
                    <option>Üretim Ruhsatları</option>
                    <option>ISO Sertifikaları</option>
                    <option>Sektörel Sertifikalar</option>
                    <option>Sigorta Belgeleri</option>
                    <option>Technical Data Sheet (TDS)</option>
                    <option>Safety Data Sheet (SDS)</option>
                    <option>Certificate of Analysis (COA)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className={LABEL_CLS}>Belge Başlığı *</label>
                <input required className={INPUT_CLS} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Örn. ISO 45001:2018 İSG Sertifikası" />
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div><label className={LABEL_CLS}>Belge Numarası</label><input className={INPUT_CLS} value={form.documentNo} onChange={(e) => setForm({ ...form, documentNo: e.target.value })} /></div>
            {!renewDoc && (
              <div><label className={LABEL_CLS}>Düzenleyen Kurum</label><input className={INPUT_CLS} value={form.issuer} onChange={(e) => setForm({ ...form, issuer: e.target.value })} placeholder="TÜV / BV / TSE" /></div>
            )}
            <div><label className={LABEL_CLS}>Geçerlilik Bitiş Tarihi</label><input type="date" className={INPUT_CLS} value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} /></div>
          </div>

          {renewDoc && (
            <div>
              <label className={LABEL_CLS}>Değişiklik / Yenileme Notu</label>
              <input className={INPUT_CLS} value={form.changeNote} onChange={(e) => setForm({ ...form, changeNote: e.target.value })} />
            </div>
          )}

          <div>
            <label className={LABEL_CLS}>Belge Dosyası (Yetkili API üzerinden sunulur)</label>
            <input
              type="file"
              onChange={(e) => setFileObj(e.target.files?.[0] ?? null)}
              className="block w-full rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-[#526071] file:mr-3 file:rounded-md file:border-0 file:bg-[#0B1F3A] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenUpload(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Kasaya Yükle</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(historyDoc)} onClose={() => setHistoryDoc(null)} title={`Versiyon Geçmişi: ${historyDoc?.title ?? ""}`}>
        <div className="space-y-2.5 text-xs">
          {historyDoc?.versions.length ? (
            historyDoc.versions.map((v) => (
              <div key={v.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 flex items-center justify-between">
                <div>
                  <div className="font-bold text-[#0B1F3A]">Versiyon v{v.versionNo} — {v.fileName}</div>
                  <div className="text-[#526071] mt-0.5">{v.changeNote} · Yükleyen: {v.uploadedBy}</div>
                </div>
              </div>
            ))
          ) : (
            <p className="text-[#526071]">Önceki versiyon kaydı bulunmuyor (v{historyDoc?.currentVersion}).</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
