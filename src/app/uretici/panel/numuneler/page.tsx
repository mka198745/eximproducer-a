"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Download, Lock, Plus, Truck } from "lucide-react";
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

interface SampleItem {
  id: string;
  orderId: string;
  poNumber: string;
  sampleCode: string;
  productName: string;
  productVersionNo: number;
  sampleVersionNo: number;
  plannedReadyDate: string;
  sentDate: string | null;
  courierName: string;
  trackingNo: string;
  technicalSpecs: string;
  testResults: string;
  status: string;
  revisionNote: string;
}

export default function NumunelerPage() {
  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [orders, setOrders] = useState<{ id: string; poNumber: string; productName: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [openNew, setOpenNew] = useState(false);
  const [editItem, setEditItem] = useState<SampleItem | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [newForm, setNewForm] = useState({
    orderId: "",
    plannedReadyDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    technicalSpecs: "",
    testResults: "",
    courierName: "DHL Express",
    trackingNo: "",
  });

  const [editForm, setEditForm] = useState({
    status: "gonderildi",
    courierName: "",
    trackingNo: "",
    testResults: "",
    incrementVersion: false,
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/samples");
    if (res.ok) {
      const d = await res.json();
      setSamples(d.samples || []);
      setOrders(d.orders || []);
      if (d.orders?.[0] && !newForm.orderId) setNewForm((p) => ({ ...p, orderId: d.orders[0].id }));
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createSample(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/samples", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newForm),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenNew(false);
      setToast({ type: "success", text: `Numune kaydı (${out.sampleCode}) oluşturuldu.` });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Oluşturulamadı." });
    }
  }

  async function updateSample(e: React.FormEvent) {
    e.preventDefault();
    if (!editItem) return;
    const res = await authFetch("/api/manufacturer/samples", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: editItem.id, ...editForm }),
    });
    if (res.ok) {
      setEditItem(null);
      setToast({
        type: "success",
        text:
          editForm.status === "onaylandi"
            ? "Numune onaylandı — İlgili EXM-PO için seri üretim kilidi açıldı!"
            : "Numune durumu ve kargo bilgileri güncellendi.",
      });
      load();
    } else {
      const out = await res.json();
      setToast({ type: "error", text: out.error || "Güncellenemedi." });
    }
  }

  if (loading) return <LoadingPanel />;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Numune & Teknik Onay Yönetimi"
        subtitle="Seri üretim öncesi numune hazırlığı, kargo takip numarası, revizyon versiyonları ve teknik onay kapısı"
        actions={
          <>
            <AuthDownloadLink href="/api/manufacturer/reports/numuneler" className={BTN_SECONDARY}>
              <Download className="h-3.5 w-3.5" />CSV Rapor
            </AuthDownloadLink>
            <button type="button" onClick={() => setOpenNew(true)} className={BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />Yeni Numune Planla
            </button>
          </>
        }
      />

      <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
        <Lock className="h-4 w-4 shrink-0 text-amber-600" />
        <span>
          <strong>Zorunlu Üretim Kuralı:</strong> Teknik numune onayı (<strong>Onaylandı</strong>) alınmadan ilgili sipariş için seri üretim aşamaları başlatılamaz. İstisnalar yalnızca EXIMERA yetkili onayıyla açılır.
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {samples.map((s) => (
          <Card key={s.id}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-xs font-extrabold text-[#1F5EFF]">{s.sampleCode} · v{s.sampleVersionNo}</div>
                <div className="font-mono text-[11px] font-semibold text-[#0B1F3A]">{s.poNumber}</div>
              </div>
              <StatusBadge status={s.status} size="xs" />
            </div>
            <h3 className="mt-2 text-sm font-bold text-[#0B1F3A]">{s.productName}</h3>
            <p className="mt-0.5 text-[11px] text-[#526071]">Ürün Spec v{s.productVersionNo} · Hazırlık: {s.plannedReadyDate}</p>

            {s.technicalSpecs && (
              <div className="mt-3 rounded-lg bg-[#F5F7FA] p-2.5 text-[11px] text-[#172033]">
                <strong>Ölçümler:</strong> {s.technicalSpecs}
              </div>
            )}
            {s.testResults && (
              <div className="mt-2 text-[11px] text-[#526071]">
                <strong className="text-[#0B1F3A]">Test:</strong> {s.testResults}
              </div>
            )}
            {s.revisionNote && s.status === "revizyon_istendi" && (
              <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                <strong>Revizyon Talebi:</strong> {s.revisionNote}
              </div>
            )}

            <div className="mt-3 flex items-center gap-1.5 text-[11px] text-[#526071]">
              <Truck className="h-3.5 w-3.5" />
              {s.trackingNo ? (
                <span>{s.courierName}: <strong className="font-mono text-[#0B1F3A]">{s.trackingNo}</strong> ({s.sentDate})</span>
              ) : (
                <span>Kargo takip numarası girilmedi</span>
              )}
            </div>

            <div className="mt-4 flex justify-between items-center border-t border-slate-100 pt-3">
              {s.status === "onaylandi" ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#00A86B]">
                  <CheckCircle2 className="h-3.5 w-3.5" />Seri üretime açık
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                  <Lock className="h-3.5 w-3.5" />Seri üretim kilitli
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditItem(s);
                  setEditForm({
                    status: s.status === "revizyon_istendi" ? "gonderildi" : s.status,
                    courierName: s.courierName || "DHL Express",
                    trackingNo: s.trackingNo || "",
                    testResults: s.testResults || "",
                    incrementVersion: s.status === "revizyon_istendi",
                  });
                }}
                className={BTN_SECONDARY}
              >
                Güncelle
              </button>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={openNew} onClose={() => setOpenNew(false)} title="Yeni Numune Planı Oluştur">
        <form onSubmit={createSample} className="space-y-3.5">
          <div>
            <label className={LABEL_CLS}>Sipariş (EXM-PO) *</label>
            <select required className={INPUT_CLS} value={newForm.orderId} onChange={(e) => setNewForm({ ...newForm, orderId: e.target.value })}>
              {orders.map((o) => <option key={o.id} value={o.id}>{o.poNumber} — {o.productName}</option>)}
            </select>
          </div>
          <div><label className={LABEL_CLS}>Planlanan Hazırlık Tarihi *</label><input type="date" required className={INPUT_CLS} value={newForm.plannedReadyDate} onChange={(e) => setNewForm({ ...newForm, plannedReadyDate: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={LABEL_CLS}>Kargo Firması</label><input className={INPUT_CLS} value={newForm.courierName} onChange={(e) => setNewForm({ ...newForm, courierName: e.target.value })} /></div>
            <div><label className={LABEL_CLS}>Takip No (opsiyonel)</label><input className={INPUT_CLS} value={newForm.trackingNo} onChange={(e) => setNewForm({ ...newForm, trackingNo: e.target.value })} /></div>
          </div>
          <div><label className={LABEL_CLS}>Teknik Ölçüm Özellikleri</label><textarea rows={2} className={INPUT_CLS} value={newForm.technicalSpecs} onChange={(e) => setNewForm({ ...newForm, technicalSpecs: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>İç Test Sonuçları</label><input className={INPUT_CLS} value={newForm.testResults} onChange={(e) => setNewForm({ ...newForm, testResults: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenNew(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Kaydet</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editItem)} onClose={() => setEditItem(null)} title={`Numune Güncelle: ${editItem?.sampleCode ?? ""}`}>
        <form onSubmit={updateSample} className="space-y-3.5">
          <div>
            <label className={LABEL_CLS}>Numune Durumu</label>
            <select className={INPUT_CLS} value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
              <option value="hazirlaniyor">Hazırlanıyor</option>
              <option value="gonderilmeye_hazir">Gönderilmeye Hazır</option>
              <option value="gonderildi">Gönderildi (Kargoda)</option>
              <option value="inceleniyor">EXIMERA İnceliyor</option>
              <option value="revizyon_istendi">Revizyon İstendi</option>
              <option value="onaylandi">Onaylandı (Seri Üretimi Aç — Demo)</option>
              <option value="reddedildi">Reddedildi</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={LABEL_CLS}>Kargo Firması</label><input className={INPUT_CLS} value={editForm.courierName} onChange={(e) => setEditForm({ ...editForm, courierName: e.target.value })} /></div>
            <div><label className={LABEL_CLS}>Kargo Takip No</label><input className={INPUT_CLS} value={editForm.trackingNo} onChange={(e) => setEditForm({ ...editForm, trackingNo: e.target.value })} placeholder="DHL-..." /></div>
          </div>
          <div><label className={LABEL_CLS}>Test Sonucu / Not</label><textarea rows={2} className={INPUT_CLS} value={editForm.testResults} onChange={(e) => setEditForm({ ...editForm, testResults: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-xs text-[#0B1F3A]">
            <input type="checkbox" checked={editForm.incrementVersion} onChange={(e) => setEditForm({ ...editForm, incrementVersion: e.target.checked })} />
            Yeni numune versiyonu olarak artır (v{(editItem?.sampleVersionNo ?? 1) + 1})
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditItem(null)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Kaydet</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
