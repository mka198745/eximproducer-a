"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Bot,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { MarkdownLite } from "@/components/ui/PortalPrimitives";
import { authFetch } from "@/lib/client-auth";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  agentNameTr?: string;
  intent?: string;
  content: string;
  explainability?: {
    usedData: string[];
    executedRules: string[];
    calculation: string;
    result: string;
    missingData: string[];
    confidencePct: number;
    recommendedActions: {
      label: string;
      href?: string;
      actionType?: string;
      payload?: Record<string, unknown>;
    }[];
  };
}

const QUICK_PROMPTS = [
  "Bugün tamamlamam gereken işler neler?",
  "Bu ayki üretim kapasitemizin ne kadarı dolu?",
  "Belgelerimde eksik olanları bul",
  "Bekleyen RFQ taleplerimi göster",
  "Üretimde gecikme yaşayan siparişlerimi listele",
  "Ödemesi yaklaşan faturalarım hangileri?",
];

export function AiAssistantDrawer({
  open,
  onClose,
  onOpen,
  orgName,
  roleNameTr,
}: {
  open: boolean;
  onClose: () => void;
  onOpen: () => void;
  orgName: string;
  roleNameTr: string;
}) {
  const [agentCode, setAgentCode] = useState("manufacturer_assistant");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState("");
  const [expandedExp, setExpandedExp] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      agentNameTr: "EXIMERA Karar Zekâsı",
      content: `Merhaba! Ben **EXIMERA Üretici Portalı AI Asistanıyım**.\n\nYalnızca **${orgName}** firmasının veritabanı kayıtları ve **${roleNameTr}** yetkileriniz kapsamında kural tabanlı, açıklanabilir yanıtlar üretirim. Harici API gerekmez.\n\nAşağıdan bir örnek soru seçebilir veya Türkçe yazabilirsiniz.`,
    },
  ]);

  async function sendPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setInput("");
    setActionNotice(null);
    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: "user", content: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);
    try {
      const res = await authFetch("/api/manufacturer/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed, agentCode, conversationId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { id: `e_${Date.now()}`, role: "assistant", content: data.error || "Bir hata oluştu." },
        ]);
      } else {
        setConversationId(data.conversationId || conversationId);
        const r = data.reply;
        setMessages((prev) => [
          ...prev,
          {
            id: data.messageId || `a_${Date.now()}`,
            role: "assistant",
            agentNameTr: r.agentNameTr,
            intent: r.intent,
            content: r.content,
            explainability: r.explainability,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `e_${Date.now()}`, role: "assistant", content: "Sunucuya bağlanılamadı." },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function triggerAction(actionType: string, payload?: Record<string, unknown>) {
    setActionNotice(null);
    const res = await authFetch("/api/manufacturer/intelligence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: actionType, agentCode, payload }),
    });
    const data = await res.json();
    if (res.ok) {
      if (actionType === "run_rules") {
        const total = (data.summary || []).reduce(
          (s: number, x: { matchedCount: number }) => s + x.matchedCount,
          0
        );
        setActionNotice(`Kural motoru çalıştırıldı: ${total} aktif bulgu güncellendi.`);
      } else {
        setActionNotice(data.message || "İşlem tamamlandı.");
      }
    } else {
      setActionNotice(data.error || "İşlem başarısız.");
    }
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={onOpen}
          className="no-print fixed bottom-5 right-5 z-40 flex items-center gap-2.5 rounded-full bg-[#0B1F3A] px-4 py-3 text-xs font-semibold text-white shadow-xl shadow-[#0B1F3A]/25 ring-1 ring-white/15 hover:bg-[#1F5EFF] transition cursor-pointer"
          aria-label="EXIMERA AI Asistanını Aç"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1F5EFF] text-white">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <span>AI Asistan</span>
          <span className="h-2 w-2 rounded-full bg-[#00A86B]" />
        </button>
      )}

      {open && (
        <aside className="no-print fixed inset-y-0 right-0 z-50 flex w-full max-w-[430px] flex-col border-l border-slate-200 bg-white shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 bg-[#0B1F3A] px-4 py-3.5 text-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1F5EFF]">
                <Bot className="h-4 w-4 text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold leading-tight truncate">EXIMERA AI Asistan</div>
                <div className="flex items-center gap-1 text-[11px] text-[#BFC5CE]">
                  <ShieldCheck className="h-3 w-3 text-[#00A86B]" />
                  <span>Kural Tabanlı · İzole Veri</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Link
                href="/uretici/panel/ai"
                onClick={onClose}
                className="rounded-lg px-2 py-1 text-[11px] font-medium text-[#BFC5CE] hover:bg-white/10 hover:text-white"
              >
                Tam Ekran
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#BFC5CE] hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Asistanı Kapat"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Agent Selector */}
          <div className="border-b border-slate-100 bg-[#F5F7FA] px-4 py-2">
            <select
              value={agentCode}
              onChange={(e) => setAgentCode(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B1F3A] focus:border-[#1F5EFF] focus:outline-none"
            >
              <option value="manufacturer_assistant">🤖 Genel Üretici Asistanı (Otomatik Yönlendirme)</option>
              <option value="production_planning_agent">🏭 Üretim Planlama Ajanı</option>
              <option value="procurement_rfq_agent">📋 RFQ & Teklif Ajanı</option>
              <option value="quality_management_agent">✅ Kalite Yönetimi Ajanı</option>
              <option value="document_assistant">📁 Belge & Sertifika Asistanı</option>
              <option value="packaging_assistant">📦 Paketleme & CBM Asistanı</option>
              <option value="finance_assistant">💳 Finans & Hakediş Asistanı</option>
              <option value="supplier_performance_agent">📊 Tedarikçi Performans Asistanı</option>
            </select>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto exm-scroll space-y-3 p-4 bg-[#F5F7FA]/50">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                {m.role === "assistant" && m.agentNameTr && (
                  <span className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#526071]">
                    {m.agentNameTr}
                  </span>
                )}
                <div
                  className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 ${
                    m.role === "user"
                      ? "bg-[#1F5EFF] text-white text-[13px]"
                      : "border border-slate-200 bg-white text-[#172033] shadow-xs"
                  }`}
                >
                  {m.role === "user" ? m.content : <MarkdownLite text={m.content} />}

                  {m.explainability && (
                    <div className="mt-2.5 border-t border-slate-100 pt-2">
                      {m.explainability.recommendedActions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {m.explainability.recommendedActions.map((act, idx) =>
                            act.href ? (
                              <Link
                                key={idx}
                                href={act.href}
                                onClick={onClose}
                                className="inline-flex items-center gap-1 rounded-md border border-[#1F5EFF]/25 bg-[#EBF2FF] px-2 py-1 text-[11px] font-semibold text-[#1749CC] hover:bg-[#1F5EFF] hover:text-white transition"
                              >
                                {act.label}
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            ) : (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => act.actionType && triggerAction(act.actionType, act.payload)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#00A86B]/30 bg-[#E6F7F0] px-2 py-1 text-[11px] font-semibold text-[#007A4D] hover:bg-[#00A86B] hover:text-white transition cursor-pointer"
                              >
                                <Play className="h-2.5 w-2.5" />
                                {act.label}
                              </button>
                            )
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedExp(expandedExp === m.id ? null : m.id)}
                        className="flex items-center gap-1 text-[11px] font-medium text-[#526071] hover:text-[#0B1F3A] cursor-pointer"
                      >
                        {expandedExp === m.id ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                        Karar Açıklanabilirliği (Güven: %{m.explainability.confidencePct})
                      </button>

                      {expandedExp === m.id && (
                        <div className="mt-1.5 rounded-lg bg-slate-50 p-2.5 text-[11px] text-[#526071] space-y-1 border border-slate-200/70">
                          <div>
                            <strong className="text-[#0B1F3A]">Veri:</strong>{" "}
                            {m.explainability.usedData.join(", ")}
                          </div>
                          <div>
                            <strong className="text-[#0B1F3A]">Kurallar:</strong>{" "}
                            {m.explainability.executedRules.join(", ")}
                          </div>
                          <div>
                            <strong className="text-[#0B1F3A]">Hesaplama:</strong>{" "}
                            {m.explainability.calculation}
                          </div>
                          {m.explainability.missingData.length > 0 && (
                            <div className="text-amber-700">
                              <strong>Eksik Veri:</strong>{" "}
                              {m.explainability.missingData.join(", ")}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="text-xs text-[#526071] italic">Veritabanı analiz ediliyor...</div>
            )}
            {actionNotice && (
              <div className="rounded-lg border border-[#00A86B]/30 bg-[#E6F7F0] px-3 py-2 text-xs font-medium text-[#006640]">
                {actionNotice}
              </div>
            )}
          </div>

          {/* Quick prompts */}
          <div className="border-t border-slate-100 bg-white px-3 py-2 flex gap-1.5 overflow-x-auto exm-scroll">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendPrompt(q)}
                className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-[#172033] hover:border-[#1F5EFF] hover:text-[#1F5EFF] transition cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(input);
            }}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Türkçe soru sorun (ör. 110x110x85 40 koli kaç CBM?)"
              className="flex-1 rounded-lg border border-slate-200 bg-[#F5F7FA] px-3 py-2 text-xs text-[#172033] focus:border-[#1F5EFF] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1F5EFF] text-white hover:bg-[#1749CC] disabled:opacity-40 cursor-pointer"
              aria-label="Gönder"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
