"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Award,
  Bell,
  Bot,
  Box,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileBadge,
  FileCheck2,
  FileSpreadsheet,
  FlaskConical,
  Gauge,
  Package,
  RefreshCw,
  ShieldAlert,
  ShoppingCart,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BTN_NAVY,
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  KpiCard,
  LoadingPanel,
  PageHeader,
  StatusBadge,
  ToastBanner,
} from "@/components/ui/PortalPrimitives";
import { formatCurrency, formatNumber } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";

interface DashboardData {
  organization: { code: string; legalName: string; tradeBrand: string; status: string };
  role: { code: string; nameTr: string };
  kpis: {
    verificationStatus: string;
    missingFirmDocs: number;
    expiringCerts: number;
    expiredCerts: number;
    activeProducts: number;
    suspendedProducts: number;
    pendingRfqs: number;
    preparingRfqs: number;
    acceptedQuotes: number;
    activeOrders: number;
    inProductionOrders: number;
    delayedOrders: number;
    pendingSamples: number;
    openNcrs: number;
    pendingPackaging: number;
    missingOrderDocs: number;
    pendingPaymentsCount: number | null;
    completedOrders: number;
    capacityUtilPct: number;
    totalCapacityTon: number;
    allocatedCapacityTon: number;
    qcPassRate: number | null;
    auditScore100: number | null;
    overallPerfScore: number | null;
  };
  capacityChart: { name: string; fullName: string; dolu: number; bos: number; kapasite: number; pct: number }[];
  orderProgressChart: {
    poNumber: string;
    shortCode: string;
    productName: string;
    progressPct: number;
    status: string;
    currentStage: string;
    deliveryDate: string;
    quantity: number;
    unit: string;
    destinationPort: string;
    destinationCountry: string;
  }[];
  upcomingDeliveries: {
    id: string;
    poNumber: string;
    productName: string;
    quantity: number;
    unit: string;
    destinationCountry: string;
    destinationPort: string;
    productionEndDate: string;
    confirmedDeliveryDate: string;
    progressPct: number;
    status: string;
  }[];
  tasks: { id: string; title: string; priority: string; module: string; relatedRef: string; dueDate: string; status: string }[];
  notifications: { id: string; type: string; title: string; body: string; linkUrl: string; isRead: boolean }[];
  aiAlerts: { id: string; ruleCode: string; severity: string; titleTr: string; detailTr: string; linkUrl: string }[];
  scorecard: { code: string; nameTr: string; weight: number; score: number | null; sampleSize: number }[];
  financeSummary: {
    totalContractUsd: number;
    totalInvoicedUsd: number;
    totalPaidUsd: number;
    pendingReceivableUsd: number;
    pendingMilestonesCount: number;
    upcomingInvoices: { id: string; invoiceNo: string; poNumber: string; remaining: number; currency: string; dueDate: string; status: string }[];
  } | null;
}

export default function GenelBakisPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningRules, setRunningRules] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await authFetch("/api/manufacturer/dashboard");
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function runRuleEngine() {
    setRunningRules(true);
    try {
      const res = await authFetch("/api/manufacturer/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_rules" }),
      });
      const json = await res.json();
      if (res.ok) {
        const total = (json.summary || []).reduce(
          (s: number, x: { matchedCount: number }) => s + x.matchedCount,
          0
        );
        setToast({
          type: "success",
          text: `AI Kural Motoru çalıştırıldı: ${json.summary.length} kural değerlendirildi, ${total} aktif bulgu güncellendi.`,
        });
        await load();
      } else {
        setToast({ type: "error", text: json.error || "Kural motoru çalıştırılamadı." });
      }
    } finally {
      setRunningRules(false);
    }
  }

  async function completeTask(id: string) {
    const res = await authFetch("/api/manufacturer/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "tamamlandi" }),
    });
    if (res.ok) {
      setToast({ type: "success", text: "Görev tamamlandı olarak işaretlendi." });
      load();
    }
  }

  if (loading && !data) return <LoadingPanel text="EXIMERA Üretici Kontrol Merkezi hazırlanıyor..." />;
  if (!data) return <LoadingPanel text="Veriler alınamadı." />;

  const { kpis } = data;

  return (
    <div>
      <ToastBanner toast={toast} onClear={() => setToast(null)} />

      <PageHeader
        title={`${data.organization.tradeBrand} — Genel Bakış`}
        subtitle={`${data.organization.legalName} (${data.organization.code}) · Aktif Rol: ${data.role.nameTr} · Kapalı devre EXIMERA operasyon özeti`}
        badge={<StatusBadge status={data.organization.status} />}
        actions={
          <>
            <button
              type="button"
              onClick={runRuleEngine}
              disabled={runningRules}
              className={BTN_SECONDARY}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${runningRules ? "animate-spin" : ""}`} />
              {runningRules ? "Taranıyor..." : "AI Kurallarını Tara"}
            </button>
            <Link href="/uretici/panel/rfq" className={BTN_PRIMARY}>
              <FileSpreadsheet className="h-3.5 w-3.5" />
              RFQ Talepleri ({kpis.pendingRfqs})
            </Link>
            <Link href="/uretici/panel/ai" className={BTN_NAVY}>
              <Bot className="h-3.5 w-3.5" />
              AI Karar Zekâsı
            </Link>
          </>
        }
      />

      {/* Primary Executive KPI Grid (6 key headline metrics) */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6 mb-4">
        <KpiCard
          label="Aktif Sipariş"
          value={kpis.activeOrders}
          subtext={`${kpis.inProductionOrders} üretimde · ${kpis.completedOrders} tamamlandı`}
          icon={<ShoppingCart className="h-4 w-4" />}
          tone="blue"
          href="/uretici/panel/siparisler"
        />
        <KpiCard
          label="Geciken Üretim"
          value={kpis.delayedOrders}
          subtext={kpis.delayedOrders > 0 ? "Acil termin takibi gerekli" : "Tüm üretimler planda"}
          icon={<AlertTriangle className="h-4 w-4" />}
          tone={kpis.delayedOrders > 0 ? "red" : "green"}
          href="/uretici/panel/uretim"
        />
        <KpiCard
          label="Bekleyen RFQ"
          value={kpis.pendingRfqs}
          subtext={`${kpis.acceptedQuotes} kabul edilen teklif`}
          icon={<FileSpreadsheet className="h-4 w-4" />}
          tone="amber"
          href="/uretici/panel/rfq"
        />
        <KpiCard
          label="Kapasite Doluluğu"
          value={`%${kpis.capacityUtilPct}`}
          subtext={`${formatNumber(kpis.allocatedCapacityTon)} / ${formatNumber(kpis.totalCapacityTon)} Ton`}
          icon={<Gauge className="h-4 w-4" />}
          tone={kpis.capacityUtilPct >= 85 ? "amber" : "navy"}
          href="/uretici/panel/kapasite"
        />
        <KpiCard
          label="Sertifika / Evrak"
          value={kpis.expiringCerts + kpis.missingOrderDocs}
          subtext={`${kpis.expiringCerts} sertifika · ${kpis.missingOrderDocs} evrak eksik`}
          icon={<FileBadge className="h-4 w-4" />}
          tone={kpis.expiredCerts > 0 ? "red" : "amber"}
          href="/uretici/panel/belgeler"
        />
        <KpiCard
          label="Performans Skoru"
          value={kpis.overallPerfScore !== null ? `${kpis.overallPerfScore}` : "—"}
          subtext={
            kpis.auditScore100 !== null
              ? `Denetim: ${kpis.auditScore100}/100`
              : "100 üzerinden ağırlıklı"
          }
          icon={<Award className="h-4 w-4" />}
          tone="green"
          href="/uretici/panel/firma"
        />
      </div>

      {/* Secondary Compact Operational Strip (Completes all Section 21.1 KPI cards without clutter) */}
      <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-6">
        <Link href="/uretici/panel/urunler" className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs hover:border-[#1F5EFF]/40 transition">
          <span className="flex items-center gap-1.5 text-[#526071]"><Package className="h-3.5 w-3.5 text-[#1F5EFF]" />Aktif Ürün</span>
          <strong className="tabular-nums text-[#0B1F3A]">{kpis.activeProducts}{kpis.suspendedProducts > 0 ? <span className="text-red-600 ml-1">({kpis.suspendedProducts} askı)</span> : ""}</strong>
        </Link>
        <Link href="/uretici/panel/numuneler" className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs hover:border-[#1F5EFF]/40 transition">
          <span className="flex items-center gap-1.5 text-[#526071]"><FlaskConical className="h-3.5 w-3.5 text-amber-600" />Numune Bekleyen</span>
          <strong className="tabular-nums text-[#0B1F3A]">{kpis.pendingSamples}</strong>
        </Link>
        <Link href="/uretici/panel/kalite" className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs hover:border-[#1F5EFF]/40 transition">
          <span className="flex items-center gap-1.5 text-[#526071]"><ShieldAlert className="h-3.5 w-3.5 text-red-600" />Açık NCR</span>
          <strong className="tabular-nums text-[#0B1F3A]">{kpis.openNcrs}</strong>
        </Link>
        <Link href="/uretici/panel/kalite" className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs hover:border-[#1F5EFF]/40 transition">
          <span className="flex items-center gap-1.5 text-[#526071]"><CheckCircle2 className="h-3.5 w-3.5 text-[#00A86B]" />Kalite Kabul</span>
          <strong className="tabular-nums text-[#0B1F3A]">{kpis.qcPassRate !== null ? `%${kpis.qcPassRate}` : "—"}</strong>
        </Link>
        <Link href="/uretici/panel/paketleme" className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs hover:border-[#1F5EFF]/40 transition">
          <span className="flex items-center gap-1.5 text-[#526071]"><Box className="h-3.5 w-3.5 text-[#0B1F3A]" />Paketleme</span>
          <strong className="tabular-nums text-[#0B1F3A]">{kpis.pendingPackaging}</strong>
        </Link>
        <Link href="/uretici/panel/evraklar" className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs hover:border-[#1F5EFF]/40 transition">
          <span className="flex items-center gap-1.5 text-[#526071]"><FileCheck2 className="h-3.5 w-3.5 text-amber-600" />Eksik Evrak</span>
          <strong className="tabular-nums text-[#0B1F3A]">{kpis.missingOrderDocs}</strong>
        </Link>
      </div>

      {/* Main Analytics Row: Capacity Chart + Order WIP Progress */}
      <div className="grid gap-5 md:grid-cols-12 mb-5">
        <Card
          className="md:col-span-6"
          title="Üretim Hattı Kapasite Kullanımı"
          subtitle="Aylık dolu sipariş yükü ve kullanılabilir boş kapasite (Ton)"
          headerRight={
            <Link href="/uretici/panel/kapasite" className="text-xs font-semibold text-[#1F5EFF] hover:underline flex items-center gap-0.5">
              Simülatör <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          <div className="h-[250px] w-full">
            {data.capacityChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.capacityChart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#526071" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#526071" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "10px",
                      border: "1px solid #E2E8F0",
                      fontSize: "12px",
                    }}
                    formatter={(val, name) => [`${formatNumber(Number(val))} Ton`, name === "dolu" ? "Sipariş Yükü" : "Boş Kapasite"]}
                  />
                  <Bar dataKey="dolu" stackId="a" fill="#1F5EFF" radius={[0, 0, 4, 4]} name="dolu" />
                  <Bar dataKey="bos" stackId="a" fill="#DDE6F5" radius={[4, 4, 0, 0]} name="bos" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-[#526071]">
                Tanımlı üretim hattı bulunamadı.
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-xs text-[#526071]">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-xs bg-[#1F5EFF]" />Dolu Kapasite</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-xs bg-[#DDE6F5]" />Kullanılabilir Kapasite</span>
            <span className="ml-auto font-medium text-[#0B1F3A] tabular-nums">
              Boş: {formatNumber(Math.max(0, kpis.totalCapacityTon - kpis.allocatedCapacityTon))} Ton/Ay
            </span>
          </div>
        </Card>

        <Card
          className="md:col-span-6"
          title="Sipariş İlerleme (WIP) Takibi"
          subtitle="EXIMERA tarafından atanmış aktif satın alma siparişlerinin canlı durumu"
          headerRight={
            <Link href="/uretici/panel/uretim" className="text-xs font-semibold text-[#1F5EFF] hover:underline flex items-center gap-0.5">
              Tüm Aşamalar <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          <div className="space-y-3.5">
            {data.orderProgressChart.map((o) => {
              const barColor =
                o.status === "gecikmede"
                  ? "bg-red-500"
                  : o.progressPct === 100
                    ? "bg-[#00A86B]"
                    : "bg-[#1F5EFF]";
              return (
                <div key={o.poNumber} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono font-bold text-[#0B1F3A] shrink-0">{o.poNumber}</span>
                      <span className="truncate text-[#526071]">{o.productName}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge status={o.status} size="xs" />
                      <span className="w-9 text-right font-bold tabular-nums text-[#0B1F3A]">%{o.progressPct}</span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${o.progressPct}%` }} />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#526071]">
                    <span>Aşama: {o.currentStage} · {formatNumber(o.quantity)} {o.unit}</span>
                    <span>{o.destinationCountry} ({o.destinationPort}) · Teslim: {o.deliveryDate}</span>
                  </div>
                </div>
              );
            })}
            {data.orderProgressChart.length === 0 && (
              <p className="py-10 text-center text-xs text-[#526071]">Henüz atanmış sipariş bulunmamaktadır.</p>
            )}
          </div>
        </Card>
      </div>

      {/* AI Early Warnings + Financial Summary (if authorized) or Upcoming Deliveries */}
      <div className="grid gap-5 md:grid-cols-12 mb-5">
        <Card
          className={data.financeSummary ? "md:col-span-7" : "md:col-span-12"}
          title="AI Erken Uyarılar & Kural Motoru"
          subtitle="Gerçek veritabanı kayıtlarından kural tabanlı olarak üretilen operasyonel riskler"
          headerRight={
            <Link href="/uretici/panel/ai?tab=kurallar" className="text-xs font-semibold text-[#1F5EFF] hover:underline flex items-center gap-0.5">
              Kural Motoru <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          <div className="divide-y divide-slate-100">
            {data.aiAlerts.map((a) => (
              <Link
                key={a.id}
                href={a.linkUrl || "/uretici/panel/ai"}
                className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0 hover:bg-slate-50/80 -mx-2 px-2 rounded-lg transition"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                      a.severity === "kritik" ? "bg-red-600" : a.severity === "uyari" ? "bg-amber-500" : "bg-[#1F5EFF]"
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0B1F3A]">{a.titleTr}</div>
                    <div className="text-[11px] text-[#526071] mt-0.5">{a.detailTr}</div>
                  </div>
                </div>
                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-[#526071]">
                  {a.ruleCode}
                </span>
              </Link>
            ))}
            {data.aiAlerts.length === 0 && (
              <div className="flex items-center gap-2 py-6 text-xs text-[#007A4D]">
                <CheckCircle2 className="h-4 w-4" />
                Aktif risk veya kural ihlali tespit edilmedi.
              </div>
            )}
          </div>
        </Card>

        {data.financeSummary && (
          <Card
            className="md:col-span-5"
            title="Finansal Özet (Yalnızca EXIMERA)"
            subtitle="Sözleşme tutarı, tahsil edilen ve bekleyen hakedişler"
            headerRight={
              <Link href="/uretici/panel/finans" className="text-xs font-semibold text-[#1F5EFF] hover:underline flex items-center gap-0.5">
                Hakedişler <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          >
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="rounded-lg border border-slate-100 bg-[#F5F7FA] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#526071]">Toplam Sözleşme</div>
                <div className="mt-1 text-base font-bold tabular-nums text-[#0B1F3A]">
                  {formatCurrency(data.financeSummary.totalContractUsd)}
                </div>
              </div>
              <div className="rounded-lg border border-[#00A86B]/20 bg-[#E6F7F0]/60 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#007A4D]">Ödenen Tutar</div>
                <div className="mt-1 text-base font-bold tabular-nums text-[#007A4D]">
                  {formatCurrency(data.financeSummary.totalPaidUsd)}
                </div>
              </div>
              <div className="rounded-lg border border-[#1F5EFF]/20 bg-[#EBF2FF]/60 p-3 col-span-2 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#1749CC]">Bekleyen Fatura Alacağı</div>
                  <div className="mt-0.5 text-lg font-extrabold tabular-nums text-[#0B1F3A]">
                    {formatCurrency(data.financeSummary.pendingReceivableUsd)}
                  </div>
                </div>
                <Wallet className="h-6 w-6 text-[#1F5EFF]" />
              </div>
            </div>
            <div className="space-y-2">
              {data.financeSummary.upcomingInvoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-[#0B1F3A]">{inv.invoiceNo}</div>
                    <div className="text-[10px] text-[#526071]">{inv.poNumber} · Vade: {inv.dueDate}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold tabular-nums text-[#0B1F3A]">{formatCurrency(inv.remaining, inv.currency)}</div>
                    <StatusBadge status={inv.status} size="xs" />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

      {/* Bottom Row: Open Tasks + Upcoming Deliveries + Notifications */}
      <div className="grid gap-5 md:grid-cols-12">
        <Card
          className="md:col-span-5"
          title="Öncelikli Görevlerim"
          headerRight={
            <Link href="/uretici/panel/gorevler" className="text-xs font-semibold text-[#1F5EFF] hover:underline">
              Tümünü Gör
            </Link>
          }
        >
          <div className="space-y-2.5">
            {data.tasks.map((t) => (
              <div key={t.id} className="flex items-start gap-2.5 rounded-lg border border-slate-100 p-2.5 hover:border-slate-200 transition">
                <button
                  type="button"
                  onClick={() => completeTask(t.id)}
                  className="mt-0.5 rounded p-0.5 text-slate-400 hover:bg-[#E6F7F0] hover:text-[#00A86B] cursor-pointer"
                  title="Tamamlandı olarak işaretle"
                >
                  <CheckSquare className="h-4 w-4" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#0B1F3A] leading-snug">{t.title}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[#526071]">
                    <span
                      className={`rounded px-1.5 py-0.5 font-bold uppercase ${
                        t.priority === "kritik"
                          ? "bg-red-100 text-red-700"
                          : t.priority === "yuksek"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {t.priority}
                    </span>
                    {t.relatedRef && <span className="font-mono">{t.relatedRef}</span>}
                    <span className="ml-auto flex items-center gap-1"><Clock className="h-3 w-3" />{t.dueDate}</span>
                  </div>
                </div>
              </div>
            ))}
            {data.tasks.length === 0 && (
              <p className="py-6 text-center text-xs text-[#526071]">Açık göreviniz yok.</p>
            )}
          </div>
        </Card>

        <Card
          className="md:col-span-4"
          title="Yaklaşan Teslimatlar"
          headerRight={<Activity className="h-4 w-4 text-slate-400" />}
        >
          <div className="space-y-2.5">
            {data.upcomingDeliveries.map((d) => (
              <Link
                key={d.id}
                href="/uretici/panel/siparisler"
                className="block rounded-lg border border-slate-100 p-2.5 hover:border-[#1F5EFF]/30 transition"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-bold text-[#0B1F3A]">{d.poNumber}</span>
                  <span className="text-[11px] font-semibold text-[#1F5EFF] tabular-nums">{d.confirmedDeliveryDate}</span>
                </div>
                <div className="mt-0.5 text-xs text-[#526071] truncate">{d.productName}</div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-[#526071]">
                  <span>{d.destinationCountry} · {d.destinationPort}</span>
                  <span className="font-semibold text-[#0B1F3A] tabular-nums">{formatNumber(d.quantity)} {d.unit} (%{d.progressPct})</span>
                </div>
              </Link>
            ))}
          </div>
        </Card>

        <Card
          className="md:col-span-3"
          title="Son Bildirimler"
          headerRight={<Bell className="h-4 w-4 text-slate-400" />}
        >
          <div className="space-y-2.5">
            {data.notifications.slice(0, 5).map((n) => (
              <Link
                key={n.id}
                href={n.linkUrl || "/uretici/panel/bildirimler"}
                className={`block rounded-lg border p-2.5 text-xs transition ${
                  n.isRead ? "border-slate-100 bg-white" : "border-[#1F5EFF]/20 bg-[#EBF2FF]/40"
                }`}
              >
                <div className="font-semibold text-[#0B1F3A] leading-snug">{n.title}</div>
                <div className="mt-0.5 text-[11px] text-[#526071] line-clamp-2">{n.body}</div>
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
