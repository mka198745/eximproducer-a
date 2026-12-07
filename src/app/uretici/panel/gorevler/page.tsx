"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, CheckSquare, Megaphone, MessageSquare, Plus, Send, ShieldCheck } from "lucide-react";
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

interface TaskItem {
  id: string;
  title: string;
  description: string;
  module: string;
  relatedRef: string;
  priority: string;
  status: string;
  assignedToName: string;
  dueDate: string;
  source: string;
}

interface ConvItem {
  id: string;
  channelType: string;
  relatedRef: string;
  subject: string;
  eximeraCounterpart: string;
  status: string;
  messages: { id: string; senderSide: string; senderName: string; senderRole: string; body: string; createdAt: string }[];
}

export default function GorevlerPage() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [convs, setConvs] = useState<ConvItem[]>([]);
  const [announcements, setAnnouncements] = useState<{ id: string; title: string; body: string; category: string; publishedAt: string }[]>([]);
  const [tab, setTab] = useState<"gorevler" | "mesajlar" | "duyurular">("gorevler");
  const [activeConvId, setActiveConvId] = useState("");
  const [replyText, setReplyText] = useState("");
  const [loading, setLoading] = useState(true);
  const [openTask, setOpenTask] = useState(false);
  const [openConv, setOpenConv] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [taskForm, setTaskForm] = useState({
    title: "",
    description: "",
    module: "siparis",
    relatedRef: "",
    priority: "orta",
    dueDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
  });

  const [convForm, setConvForm] = useState({
    channelType: "siparis",
    relatedRef: "",
    subject: "",
    body: "",
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/tasks");
    if (res.ok) {
      const d = await res.json();
      setTasks(d.tasks || []);
      setConvs(d.conversations || []);
      setAnnouncements(d.announcements || []);
      if (d.conversations?.[0] && !activeConvId) setActiveConvId(d.conversations[0].id);
    }
    setLoading(false);
  }

  useEffect(() => {
    const apply = (t: string | null) => {
      if (t === "mesajlar" || t === "duyurular") setTab(t);
      else setTab("gorevler");
    };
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

  async function setTaskStatus(id: string, status: string) {
    const res = await authFetch("/api/manufacturer/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) load();
  }

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "task", ...taskForm }),
    });
    if (res.ok) {
      setOpenTask(false);
      setTaskForm((p) => ({ ...p, title: "", description: "" }));
      setToast({ type: "success", text: "Yeni görev eklendi." });
      load();
    }
  }

  async function createConv(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "conversation", ...convForm }),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenConv(false);
      setConvForm({ channelType: "siparis", relatedRef: "", subject: "", body: "" });
      setActiveConvId(out.id);
      setTab("mesajlar");
      setToast({ type: "success", text: "EXIMERA operasyon masasına yeni yazışma açıldı." });
      load();
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!replyText.trim() || !activeConvId) return;
    const res = await authFetch("/api/manufacturer/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "message", conversationId: activeConvId, body: replyText }),
    });
    if (res.ok) {
      setReplyText("");
      load();
    }
  }

  if (loading) return <LoadingPanel />;

  const activeConv = convs.find((c) => c.id === activeConvId) || convs[0];

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="Görevlerim & EXIMERA İletişim Merkezi"
        subtitle="Operasyonel görevler, yalnızca EXIMERA birimleriyle kayıtlı yazışmalar ve kurumsal duyurular"
        actions={
          <>
            <button type="button" onClick={() => setOpenConv(true)} className={BTN_SECONDARY}>
              <MessageSquare className="h-3.5 w-3.5" />EXIMERA&apos;ya Yaz
            </button>
            <button type="button" onClick={() => setOpenTask(true)} className={BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />Yeni Görev
            </button>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button type="button" onClick={() => setTab("gorevler")} className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${tab === "gorevler" ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"}`}>
          <CheckSquare className="h-3.5 w-3.5" />Görevler ({tasks.filter((t) => t.status !== "tamamlandi").length} açık)
        </button>
        <button type="button" onClick={() => setTab("mesajlar")} className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${tab === "mesajlar" ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"}`}>
          <MessageSquare className="h-3.5 w-3.5" />EXIMERA Mesajları ({convs.length})
        </button>
        <button type="button" onClick={() => setTab("duyurular")} className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${tab === "duyurular" ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"}`}>
          <Megaphone className="h-3.5 w-3.5" />Duyurular ({announcements.length})
        </button>
      </div>

      {tab === "gorevler" && (
        <Card noPad>
          <div className="divide-y divide-slate-100">
            {tasks.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs hover:bg-slate-50/70">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${t.priority === "kritik" ? "bg-red-100 text-red-700" : t.priority === "yuksek" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
                      {t.priority}
                    </span>
                    <span className="rounded bg-[#EBF2FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#1749CC] uppercase">{t.source}</span>
                    {t.relatedRef && <span className="font-mono text-[11px] font-bold text-[#0B1F3A]">{t.relatedRef}</span>}
                  </div>
                  <div className={`mt-1 text-sm font-semibold ${t.status === "tamamlandi" ? "line-through text-slate-400" : "text-[#0B1F3A]"}`}>{t.title}</div>
                  {t.description && <div className="mt-0.5 text-[#526071]">{t.description}</div>}
                  <div className="mt-1 text-[10px] text-[#526071]">Sorumlu: {t.assignedToName} · Son tarih: <strong>{t.dueDate}</strong></div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge status={t.status} size="xs" />
                  {t.status !== "tamamlandi" ? (
                    <button type="button" onClick={() => setTaskStatus(t.id, "tamamlandi")} className="inline-flex items-center gap-1 rounded-md bg-[#E6F7F0] px-2.5 py-1.5 text-[11px] font-semibold text-[#007A4D] hover:bg-[#00A86B] hover:text-white cursor-pointer">
                      <CheckCircle2 className="h-3.5 w-3.5" />Tamamla
                    </button>
                  ) : (
                    <button type="button" onClick={() => setTaskStatus(t.id, "acik")} className="text-[11px] text-[#526071] hover:underline cursor-pointer">
                      Yeniden Aç
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "mesajlar" && (
        <div>
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-[#00A86B]/25 bg-[#E6F7F0]/60 px-4 py-2.5 text-xs text-[#0B1F3A]">
            <ShieldCheck className="h-4 w-4 text-[#00A86B] shrink-0" />
            Tüm iletişim yalnızca <strong>EXIMERA operasyon birimleri</strong> ile yürütülür ve kayıt altına alınır. Nihai alıcıyla doğrudan mesajlaşma kanalı yoktur.
          </div>
          <div className="grid gap-4 md:grid-cols-12">
            <div className="md:col-span-4 space-y-2">
              {convs.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveConvId(c.id)}
                  className={`w-full rounded-xl border p-3.5 text-left text-xs transition cursor-pointer ${
                    activeConv?.id === c.id ? "border-[#1F5EFF] bg-[#EBF2FF]/60" : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#0B1F3A]">{c.channelType}</span>
                    {c.relatedRef && <span className="font-mono text-[10px] text-[#1F5EFF]">{c.relatedRef}</span>}
                  </div>
                  <div className="mt-1.5 font-bold text-[#0B1F3A] leading-snug">{c.subject}</div>
                  <div className="mt-1 text-[10px] text-[#526071]">{c.eximeraCounterpart}</div>
                </button>
              ))}
            </div>

            <Card className="md:col-span-8" title={activeConv?.subject || "Yazışma Seçin"} subtitle={activeConv?.eximeraCounterpart}>
              {activeConv ? (
                <div className="flex flex-col gap-3">
                  <div className="max-h-[360px] overflow-y-auto exm-scroll space-y-3 pr-1">
                    {activeConv.messages.map((m) => (
                      <div key={m.id} className={`flex flex-col ${m.senderSide === "uretici" ? "items-end" : "items-start"}`}>
                        <span className="mb-0.5 text-[10px] font-semibold text-[#526071]">
                          {m.senderName} {m.senderRole ? `· ${m.senderRole}` : ""}
                        </span>
                        <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${m.senderSide === "uretici" ? "bg-[#1F5EFF] text-white" : "bg-[#F5F7FA] border border-slate-200 text-[#0B1F3A]"}`}>
                          {m.body}
                        </div>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={sendReply} className="flex gap-2 border-t border-slate-100 pt-3">
                    <input
                      className={INPUT_CLS}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="EXIMERA ekibine yanıtınızı yazın..."
                    />
                    <button type="submit" className={BTN_PRIMARY}><Send className="h-3.5 w-3.5" />Gönder</button>
                  </form>
                </div>
              ) : (
                <p className="text-xs text-[#526071]">Henüz yazışma bulunmuyor.</p>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === "duyurular" && (
        <div className="space-y-3">
          {announcements.map((a) => (
            <Card key={a.id}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="rounded bg-[#EBF2FF] px-2 py-0.5 font-bold text-[#1749CC]">{a.category}</span>
                <span className="text-[#526071] tabular-nums">{a.publishedAt}</span>
              </div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">{a.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#526071]">{a.body}</p>
            </Card>
          ))}
        </div>
      )}

      <Modal open={openTask} onClose={() => setOpenTask(false)} title="Yeni Görev Oluştur">
        <form onSubmit={createTask} className="space-y-3">
          <div><label className={LABEL_CLS}>Görev Başlığı *</label><input required className={INPUT_CLS} value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} /></div>
          <div className="grid grid-cols-3 gap-2.5">
            <div><label className={LABEL_CLS}>Modül</label><select className={INPUT_CLS} value={taskForm.module} onChange={(e) => setTaskForm({ ...taskForm, module: e.target.value })}><option value="siparis">Sipariş</option><option value="rfq">RFQ</option><option value="uretim">Üretim</option><option value="kalite">Kalite</option><option value="belge">Belge</option><option value="evrak">Evrak</option><option value="finans">Finans</option></select></div>
            <div><label className={LABEL_CLS}>Öncelik</label><select className={INPUT_CLS} value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}><option value="dusuk">Düşük</option><option value="orta">Orta</option><option value="yuksek">Yüksek</option><option value="kritik">Kritik</option></select></div>
            <div><label className={LABEL_CLS}>Son Tarih</label><input type="date" required className={INPUT_CLS} value={taskForm.dueDate} onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })} /></div>
          </div>
          <div><label className={LABEL_CLS}>İlgili Referans (EXM-PO / RFQ)</label><input className={INPUT_CLS} value={taskForm.relatedRef} onChange={(e) => setTaskForm({ ...taskForm, relatedRef: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Açıklama</label><textarea rows={2} className={INPUT_CLS} value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenTask(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Kaydet</button>
          </div>
        </form>
      </Modal>

      <Modal open={openConv} onClose={() => setOpenConv(false)} title="EXIMERA Operasyon Masasına Yeni Yazışma">
        <form onSubmit={createConv} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Kanal</label>
              <select className={INPUT_CLS} value={convForm.channelType} onChange={(e) => setConvForm({ ...convForm, channelType: e.target.value })}>
                <option value="siparis">Sipariş Yazışması</option>
                <option value="rfq">RFQ Yazışması</option>
                <option value="teknik_revizyon">Teknik Revizyon</option>
                <option value="evrak">Evrak Talebi</option>
                <option value="destek">Destek Talebi</option>
                <option value="toplanti_notu">Toplantı Notu</option>
              </select>
            </div>
            <div><label className={LABEL_CLS}>Referans No</label><input className={INPUT_CLS} value={convForm.relatedRef} onChange={(e) => setConvForm({ ...convForm, relatedRef: e.target.value })} placeholder="EXM-PO-..." /></div>
          </div>
          <div><label className={LABEL_CLS}>Konu *</label><input required className={INPUT_CLS} value={convForm.subject} onChange={(e) => setConvForm({ ...convForm, subject: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Mesajınız *</label><textarea rows={3} required className={INPUT_CLS} value={convForm.body} onChange={(e) => setConvForm({ ...convForm, body: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenConv(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Gönder</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
