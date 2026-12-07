"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Play,
  Plus,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  INPUT_CLS,
  LABEL_CLS,
  LoadingPanel,
  MarkdownLite,
  Modal,
  PageHeader,
  StatusBadge,
  ToastBanner,
} from "@/components/ui/PortalPrimitives";
import { formatDateTr } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";

interface AgentDef {
  id: string;
  code: string;
  nameTr: string;
  descriptionTr: string;
  capabilities: string[];
  samplePrompts: string[];
}

interface RuleDef {
  id: string;
  code: string;
  nameTr: string;
  module: string;
  conditionDescTr: string;
  actionDescTr: string;
  severity: string;
  priority: number;
  versionNo: number;
  isActive: boolean;
}

interface ApprovalItem {
  id: string;
  agentCode: string;
  actionType: string;
  titleTr: string;
  descriptionTr: string;
  status: string;
  requestedBy: string;
  decidedBy: string | null;
}

interface Explainability {
  usedData: string[];
  executedRules: string[];
  calculation: string;
  result: string;
  missingData: string[];
  confidencePct: number;
  recommendedActions: { label: string; href?: string; actionType?: string; payload?: Record<string, unknown> }[];
}

interface Msg {
  id: string;
  role: "user" | "assistant";
  agentCode: string;
  content: string;
  intent?: string | null;
  explainability?: Explainability | null;
}

export default function AiStudioPage() {
  const [tab, setTab] = useState<"asistan" | "kurallar" | "onaylar" | "kb">("asistan");
  const [agents, setAgents] = useState<AgentDef[]>([]);
  const [selectedAgent, setSelectedAgent] = useState("manufacturer_assistant");
  const [rules, setRules] = useState<RuleDef[]>([]);
  const [executions, setExecutions] = useState<{ id: string; ruleCode: string; matchedCount: number; findings: string[]; executedAt: string; executedBy: string }[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [kb, setKb] = useState<{ id: string; code: string; category: string; titleTr: string; contentTr: string; versionNo: number }[]>([]);
  const [chat, setChat] = useState<Msg[]>([]);
  const [lastExplain, setLastExplain] = useState<Explainability | null>(null);
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [openRule, setOpenRule] = useState(false);
  const [kbSearch, setKbSearch] = useState("");
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [ruleForm, setRuleForm] = useState({
    code: "",
    nameTr: "",
    module: "kapasite",
    conditionType: "capacity_overload",
    thresholdValue: "80",
    conditionDescTr: "",
    actionDescTr: "",
    severity: "uyari",
    priority: "15",
  });

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/intelligence");
    if (res.ok) {
      const d = await res.json();
      setAgents(d.agents || []);
      setRules(d.rules || []);
      setExecutions(d.executions || []);
      setApprovals(d.approvals || []);
      setKb(d.knowledgeBase || []);
      setChat(d.recentMessages || []);
      const lastA = [...(d.recentMessages || [])].reverse().find((m: Msg) => m.explainability);
      if (lastA?.explainability) setLastExplain(lastA.explainability);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (typeof window !== "undefined") {
      const t = new URLSearchParams(window.location.search).get("tab");
      if (t === "kurallar" || t === "onaylar" || t === "kb") setTab(t);
    }
    load();
  }, []);

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setPrompt("");
    setSending(true);
    setChat((p) => [...p, { id: `u_${Date.now()}`, role: "user", agentCode: selectedAgent, content: trimmed }]);
    try {
      const res = await authFetch("/api/manufacturer/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed, agentCode: selectedAgent }),
      });
      const out = await res.json();
      if (res.ok) {
        const r = out.reply;
        setChat((p) => [
          ...p,
          { id: out.messageId || `a_${Date.now()}`, role: "assistant", agentCode: r.agentCode, content: r.content, intent: r.intent, explainability: r.explainability },
        ]);
        setLastExplain(r.explainability);
      } else {
        setToast({ type: "error", text: out.error || "Sorgu işlenemedi." });
      }
    } finally {
      setSending(false);
    }
  }

  async function runRulesNow() {
    const res = await authFetch("/api/manufacturer/intelligence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "run_rules" }),
    });
    const out = await res.json();
    if (res.ok) {
      const matched = (out.summary || []).reduce((s: number, x: { matchedCount: number }) => s + x.matchedCount, 0);
      setToast({ type: "success", text: `Kural motoru tamamlandı: ${out.summary.length} kural test edildi, ${matched} gerçek bulgu üretildi.` });
      load();
    }
  }

  async function toggleRule(id: string, isActive: boolean) {
    const res = await authFetch("/api/manufacturer/intelligence", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "toggle_rule", id, isActive }),
    });
    if (res.ok) {
      setToast({ type: "success", text: "Kural durumu güncellendi ve versiyon artırıldı." });
      load();
    } else {
      const out = await res.json();
      setToast({ type: "error", text: out.error || "Yetkiniz yok." });
    }
  }

  async function createRule(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch("/api/manufacturer/intelligence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_rule", ...ruleForm }),
    });
    const out = await res.json();
    if (res.ok) {
      setOpenRule(false);
      setToast({ type: "success", text: "Yeni karar kuralı oluşturuldu." });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Kural oluşturulamadı." });
    }
  }

  async function decideApproval(id: string, decision: "onaylandi" | "reddedildi") {
    const res = await authFetch("/api/manufacturer/intelligence", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "decide_approval", id, decision }),
    });
    const out = await res.json();
    if (res.ok) {
      setToast({ type: "success", text: decision === "onaylandi" ? "Aksiyon yetkili onayıyla işlendi." : "Aksiyon taslağı reddedildi." });
      load();
    } else {
      setToast({ type: "error", text: out.error || "Onay yetkiniz yok." });
    }
  }

  if (loading) return <LoadingPanel />;

  const activeAgentObj = agents.find((a) => a.code === selectedAgent) || agents[0];
  const pendingApprovalCount = approvals.filter((a) => a.status === "onay_bekliyor").length;
  const filteredKb = kb.filter((k) =>
    `${k.titleTr} ${k.contentTr} ${k.category}`.toLocaleLowerCase("tr-TR").includes(kbSearch.toLocaleLowerCase("tr-TR"))
  );

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />
      <PageHeader
        title="AI Asistanlarım & Karar Zekâsı"
        subtitle="Harici API gerektirmeyen, tamamen Türkçe kural tabanlı NLP motoru, 8 uzman ajan, açıklanabilirlik ve insan onaylı agentic iş akışları"
        actions={
          <button type="button" onClick={runRulesNow} className={BTN_PRIMARY}>
            <Play className="h-3.5 w-3.5" />Kuralları Şimdi Çalıştır
          </button>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          ["asistan", `8 Uzman AI Ajanı (${agents.length} erişilebilir)`, Bot],
          ["kurallar", `Kural Motoru (${rules.length})`, Cpu],
          ["onaylar", `İnsan Onayı Kuyruğu (${pendingApprovalCount})`, ShieldCheck],
          ["kb", `Bilgi Tabanı (${kb.length})`, BookOpen],
        ].map(([k, lbl, Icon]) => {
          const Ic = Icon as React.ComponentType<{ className?: string }>;
          return (
            <button
              key={k as string}
              type="button"
              onClick={() => setTab(k as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                tab === k ? "bg-[#0B1F3A] text-white" : "border border-slate-200 bg-white text-[#526071]"
              }`}
            >
              <Ic className="h-3.5 w-3.5" />{lbl as string}
            </button>
          );
        })}
      </div>

      {tab === "asistan" && (
        <div className="grid gap-5 md:grid-cols-12">
          {/* Left: Agent Registry */}
          <div className="md:col-span-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#526071] px-1">Ajan Kayıt Defteri</div>
            {agents.map((ag) => (
              <button
                key={ag.code}
                type="button"
                onClick={() => setSelectedAgent(ag.code)}
                className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                  selectedAgent === ag.code
                    ? "border-[#1F5EFF] bg-[#EBF2FF]/70 shadow-xs"
                    : "border-slate-200 bg-white hover:border-[#1F5EFF]/40"
                }`}
              >
                <div className="text-xs font-bold text-[#0B1F3A]">{ag.nameTr}</div>
                <div className="mt-0.5 text-[11px] text-[#526071] line-clamp-2">{ag.descriptionTr}</div>
              </button>
            ))}
          </div>

          {/* Center: Chat Workspace */}
          <Card
            className="md:col-span-6 flex flex-col"
            title={activeAgentObj?.nameTr || "EXIMERA AI"}
            subtitle={activeAgentObj?.descriptionTr}
          >
            <div className="h-[390px] overflow-y-auto exm-scroll space-y-3 pr-1 mb-3">
              {chat.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-200 bg-[#F5F7FA] p-5 text-center text-xs text-[#526071]">
                  Türkçe doğal dilde bir soru sorun. Tüm cevaplar yalnızca kendi organizasyonunuzun canlı veritabanı kayıtlarından üretilir.
                </div>
              )}
              {chat.map((m) => (
                <div
                  key={m.id}
                  onClick={() => m.explainability && setLastExplain(m.explainability)}
                  className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-4 py-2.5 ${
                      m.role === "user"
                        ? "bg-[#1F5EFF] text-white text-xs"
                        : "border border-slate-200 bg-[#F5F7FA] text-[#172033] cursor-pointer hover:border-[#1F5EFF]/40"
                    }`}
                  >
                    {m.role === "user" ? m.content : <MarkdownLite text={m.content} />}
                    {m.explainability?.recommendedActions && m.explainability.recommendedActions.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-2">
                        {m.explainability.recommendedActions.map((a, i) =>
                          a.href ? (
                            <Link key={i} href={a.href} className="inline-flex items-center gap-1 rounded bg-white border border-[#1F5EFF]/30 px-2 py-1 text-[11px] font-semibold text-[#1749CC] hover:bg-[#1F5EFF] hover:text-white">
                              {a.label}<ExternalLink className="h-3 w-3" />
                            </Link>
                          ) : null
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {sending && <div className="text-xs italic text-[#526071]">Intent eşleştiriliyor ve veritabanı sorgulanıyor...</div>}
            </div>

            {activeAgentObj?.samplePrompts && (
              <div className="mb-3 flex flex-wrap gap-1.5">
                {activeAgentObj.samplePrompts.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => ask(sp)}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-[#0B1F3A] hover:border-[#1F5EFF] hover:text-[#1F5EFF] cursor-pointer"
                  >
                    {sp}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(prompt);
              }}
              className="flex gap-2 border-t border-slate-100 pt-3"
            >
              <input
                className={INPUT_CLS}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Örn. Bu hafta üretimi bitmesi gereken siparişleri göster..."
              />
              <button type="submit" disabled={sending} className={BTN_PRIMARY}>
                <Send className="h-3.5 w-3.5" />Sor
              </button>
            </form>
          </Card>

          {/* Right: Explainability Panel */}
          <Card className="md:col-span-3" title="Karar Açıklanabilirliği" subtitle="Son seçili AI yanıtının denetlenebilir izi">
            {lastExplain ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-lg bg-[#0B1F3A] p-3 text-white flex items-center justify-between">
                  <span className="text-[11px] text-[#BFC5CE]">Güven Seviyesi</span>
                  <span className="text-base font-extrabold text-[#00A86B] tabular-nums">%{lastExplain.confidencePct}</span>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#526071]">Kullanılan Veri Kaynakları</div>
                  <ul className="mt-1 space-y-1 font-mono text-[11px] text-[#0B1F3A]">
                    {lastExplain.usedData.map((u, i) => <li key={i}>• {u}</li>)}
                  </ul>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#526071]">Çalışan Kurallar</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {lastExplain.executedRules.map((r) => (
                      <span key={r} className="rounded bg-[#EBF2FF] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#1749CC]">{r}</span>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#526071]">Hesaplama / Mantık</div>
                  <p className="mt-1 rounded bg-slate-50 p-2 font-mono text-[11px] text-[#172033]">{lastExplain.calculation}</p>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#526071]">Sonuç</div>
                  <p className="mt-0.5 text-[#0B1F3A] font-medium">{lastExplain.result}</p>
                </div>
                {lastExplain.missingData.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                    <strong>Eksik Veri:</strong> {lastExplain.missingData.join(", ")}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#526071]">Bir soru sorduğunuzda kullanılan tablolar, çalışan kurallar, hesaplama ve güven seviyesi burada görüntülenir.</p>
            )}
          </Card>
        </div>
      )}

      {tab === "kurallar" && (
        <div className="space-y-5">
          <Card
            title="Dinamik Kural Motoru (Rule Engine)"
            subtitle="Aktif/pasif yönetilebilir, versiyonlu ve canlı veritabanı üzerinde test edilebilir karar kuralları"
            headerRight={
              <div className="flex gap-2">
                <button type="button" onClick={() => setOpenRule(true)} className={BTN_SECONDARY}>
                  <Plus className="h-3.5 w-3.5" />Yeni Kural
                </button>
                <button type="button" onClick={runRulesNow} className={BTN_PRIMARY}>
                  <Play className="h-3.5 w-3.5" />Tümünü Test Et
                </button>
              </div>
            }
            noPad
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-[#F5F7FA] text-[11px] uppercase tracking-wider text-[#526071]">
                  <tr>
                    <th className="px-5 py-3">Kural Kodu & Adı</th>
                    <th className="px-4 py-3">Koşul</th>
                    <th className="px-4 py-3">Aksiyon</th>
                    <th className="px-3 py-3 text-center">Öncelik / Ver</th>
                    <th className="px-5 py-3 text-right">Durum</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <td className="px-5 py-3.5">
                        <div className="font-mono font-bold text-[#1F5EFF]">{r.code}</div>
                        <div className="font-semibold text-[#0B1F3A]">{r.nameTr}</div>
                      </td>
                      <td className="px-4 py-3.5 text-[#526071] max-w-xs">{r.conditionDescTr}</td>
                      <td className="px-4 py-3.5 text-[#526071] max-w-xs">{r.actionDescTr}</td>
                      <td className="px-3 py-3.5 text-center font-mono">P{r.priority} · v{r.versionNo}</td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => toggleRule(r.id, !r.isActive)}
                          className={`rounded-full px-3 py-1 text-[11px] font-bold cursor-pointer ${
                            r.isActive ? "bg-[#E6F7F0] text-[#007A4D]" : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {r.isActive ? "Aktif" : "Pasif"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="Son Kural Çalışma Geçmişi" noPad>
            <div className="divide-y divide-slate-100 text-xs">
              {executions.slice(0, 10).map((ex) => (
                <div key={ex.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                  <div>
                    <span className="font-mono font-bold text-[#0B1F3A]">{ex.ruleCode}</span>
                    <span className="ml-2 text-[#526071]">({ex.executedBy} · {formatDateTr(ex.executedAt)})</span>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${ex.matchedCount > 0 ? "bg-amber-100 text-amber-800" : "bg-[#E6F7F0] text-[#007A4D]"}`}>
                    {ex.matchedCount} bulgu
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === "onaylar" && (
        <Card
          title="İnsan Onayı Zorunlu Agentic Aksiyonlar"
          subtitle="Teklif gönderme, kesin termin değiştirme, NCR kapatma, fatura onaylama ve sipariş kabul/iptal işlemlerinde yetkili onayı zorunludur. AI asla ödeme yapmaz."
        >
          <div className="space-y-3">
            {approvals.map((ap) => (
              <div key={ap.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-[#F5F7FA] p-4 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={ap.status} size="xs" />
                    <span className="font-mono text-[10px] text-[#526071]">{ap.actionType} · {ap.requestedBy}</span>
                  </div>
                  <div className="mt-1 text-sm font-bold text-[#0B1F3A]">{ap.titleTr}</div>
                  <p className="mt-0.5 text-[#526071]">{ap.descriptionTr}</p>
                </div>
                {ap.status === "onay_bekliyor" ? (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => decideApproval(ap.id, "reddedildi")} className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer">
                      <XCircle className="h-3.5 w-3.5" />Reddet
                    </button>
                    <button type="button" onClick={() => decideApproval(ap.id, "onaylandi")} className="inline-flex items-center gap-1 rounded-lg bg-[#00A86B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#008C59] cursor-pointer">
                      <CheckCircle2 className="h-3.5 w-3.5" />Onayla & Uygula
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-[#526071]">Karar: {ap.decidedBy || "—"}</span>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "kb" && (
        <div className="space-y-4">
          <input
            className={`${INPUT_CLS} max-w-md`}
            value={kbSearch}
            onChange={(e) => setKbSearch(e.target.value)}
            placeholder="EXIMERA prosedür ve kurallarında ara..."
          />
          <div className="grid gap-4 md:grid-cols-2">
            {filteredKb.map((doc) => (
              <Card key={doc.id}>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="rounded bg-[#EBF2FF] px-2 py-0.5 font-bold text-[#1749CC]">{doc.category}</span>
                  <span className="font-mono text-[#526071]">{doc.code} · v{doc.versionNo}</span>
                </div>
                <h3 className="text-sm font-bold text-[#0B1F3A]">{doc.titleTr}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#526071]">{doc.contentTr}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Modal open={openRule} onClose={() => setOpenRule(false)} title="Yeni AI Karar Kuralı Ekle">
        <form onSubmit={createRule} className="grid gap-3 sm:grid-cols-2">
          <div><label className={LABEL_CLS}>Kural Kodu *</label><input required className={`${INPUT_CLS} font-mono`} value={ruleForm.code} onChange={(e) => setRuleForm({ ...ruleForm, code: e.target.value })} placeholder="CUSTOM_CAP_WARN" /></div>
          <div><label className={LABEL_CLS}>Modül *</label><input required className={INPUT_CLS} value={ruleForm.module} onChange={(e) => setRuleForm({ ...ruleForm, module: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Kural Adı *</label><input required className={INPUT_CLS} value={ruleForm.nameTr} onChange={(e) => setRuleForm({ ...ruleForm, nameTr: e.target.value })} /></div>
          <div>
            <label className={LABEL_CLS}>Koşul Motoru</label>
            <select className={INPUT_CLS} value={ruleForm.conditionType} onChange={(e) => setRuleForm({ ...ruleForm, conditionType: e.target.value })}>
              <option value="capacity_overload">Kapasite Yoğunluğu (%)</option>
              <option value="cert_expiry_30">Sertifika Kritik Süre (Gün)</option>
              <option value="quote_deadline_soon">RFQ Son Tarih (Gün)</option>
              <option value="production_delay">Üretim Gecikmesi</option>
              <option value="missing_order_doc">Eksik Sipariş Evrakı</option>
            </select>
          </div>
          <div><label className={LABEL_CLS}>Eşik Değer</label><input type="number" className={INPUT_CLS} value={ruleForm.thresholdValue} onChange={(e) => setRuleForm({ ...ruleForm, thresholdValue: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Koşul Açıklaması *</label><input required className={INPUT_CLS} value={ruleForm.conditionDescTr} onChange={(e) => setRuleForm({ ...ruleForm, conditionDescTr: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={LABEL_CLS}>Aksiyon Açıklaması *</label><input required className={INPUT_CLS} value={ruleForm.actionDescTr} onChange={(e) => setRuleForm({ ...ruleForm, actionDescTr: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenRule(false)} className={BTN_SECONDARY}>İptal</button>
            <button type="submit" className={BTN_PRIMARY}>Kuralı Kaydet</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
