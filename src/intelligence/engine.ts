import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  aiActionApprovals,
  aiAlerts,
  aiKnowledgeDocuments,
  aiRuleExecutions,
  aiRules,
  factoryProductionLines,
  manufacturerDocuments,
  manufacturerFactories,
  nonConformityReports,
  orderDocuments,
  packagingPlans,
  paymentMilestones,
  performanceCriteria,
  performanceScores,
  productionDelays,
  products,
  purchaseOrders,
  qualityInspections,
  rfqs,
  sampleRecords,
  supplierInvoices,
  supplierQuotes,
  tasks,
} from "@/db/schema";
import { AuthContext } from "@/lib/auth/session";
import { daysUntil, formatCurrency, formatNumber } from "@/lib/manufacturer-db/adapter";
import { generateId } from "@/lib/security/crypto";
import { hasPermission, STATUS_LABELS_TR } from "@/lib/security/rbac";

export interface ExplainabilityPayload {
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
}

export interface AssistantReply {
  agentCode: string;
  agentNameTr: string;
  intent: string;
  entities: Record<string, unknown>;
  content: string;
  explainability: ExplainabilityPayload;
}

function normalizeTr(text: string): string {
  return text
    .toLocaleLowerCase("tr-TR")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ı/g, "i")
    .replace(/İ/g, "i")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9\s\-_./]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractEntities(raw: string): Record<string, unknown> {
  const poMatch = raw.toUpperCase().match(/EXM-PO-\d{4}-\d{4,6}/);
  const rfqMatch = raw.toUpperCase().match(/EXM-RFQ-\d{4}-\d{3,6}/);
  const dimMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*[xX*×]\s*(\d+(?:[.,]\d+)?)\s*[xX*×]\s*(\d+(?:[.,]\d+)?)/);
  const cartonMatch = raw.toLocaleLowerCase("tr-TR").match(/(\d+)\s*(?:koli|adet|palet|kutu)/);
  const norm = normalizeTr(raw);

  let timeScope: string | null = null;
  if (norm.includes("bugun")) timeScope = "bugun";
  else if (norm.includes("bu hafta") || norm.includes("hafta")) timeScope = "bu_hafta";
  else if (norm.includes("bu ay") || norm.includes("aylik")) timeScope = "bu_ay";

  return {
    ...(poMatch ? { poNumber: poMatch[0] } : {}),
    ...(rfqMatch ? { rfqCode: rfqMatch[0] } : {}),
    ...(dimMatch
      ? {
          dimensionsCm: [
            Number(dimMatch[1].replace(",", ".")),
            Number(dimMatch[2].replace(",", ".")),
            Number(dimMatch[3].replace(",", ".")),
          ],
        }
      : {}),
    ...(cartonMatch ? { cartonCount: Number(cartonMatch[1]) } : {}),
    ...(timeScope ? { timeScope } : {}),
  };
}

function detectIntent(
  raw: string,
  requestedAgent: string
): { intent: string; agentCode: string; confidence: number } {
  const norm = normalizeTr(raw);

  // Security / forbidden buyer query detection
  if (
    norm.includes("nihai alici") ||
    norm.includes("alici kim") ||
    norm.includes("alici adi") ||
    norm.includes("alici telefon") ||
    norm.includes("satis fiyati") ||
    norm.includes("kar marji") ||
    norm.includes("diger tedarikci") ||
    norm.includes("baska uretici") ||
    norm.includes("ege polimer") && norm.includes("anadolu")
  ) {
    return { intent: "security_boundary", agentCode: "manufacturer_assistant", confidence: 99 };
  }

  // Packaging / CBM
  if (
    norm.includes("cbm") ||
    norm.includes("paket") ||
    norm.includes("koli") ||
    norm.includes("palet") ||
    norm.includes("etiket") ||
    norm.includes("agirlik") ||
    norm.includes("yukleme") ||
    /\d+\s*[x*×]\s*\d+\s*[x*×]\s*\d+/i.test(raw)
  ) {
    return { intent: "packaging_query", agentCode: "packaging_assistant", confidence: 93 };
  }

  // Finance / invoice / payment milestones
  if (
    norm.includes("fatura") ||
    norm.includes("odeme") ||
    norm.includes("hakedis") ||
    norm.includes("vade") ||
    norm.includes("finans") ||
    norm.includes("alacak") ||
    norm.includes("bakiye")
  ) {
    return { intent: "finance_query", agentCode: "finance_assistant", confidence: 95 };
  }

  // Quality / NCR / CAPA / defects
  if (
    norm.includes("kalite") ||
    norm.includes("ncr") ||
    norm.includes("uygunsuzluk") ||
    norm.includes("hata") ||
    norm.includes("capa") ||
    norm.includes("duzeltici") ||
    norm.includes("test sonuc") ||
    norm.includes("tekrarlanan")
  ) {
    return { intent: "quality_query", agentCode: "quality_management_agent", confidence: 94 };
  }

  // Documents / certificates / expiry
  if (
    norm.includes("belge") ||
    norm.includes("evrak") ||
    norm.includes("sertifika") ||
    norm.includes("iso") ||
    norm.includes("suresi") ||
    norm.includes("eksik") ||
    norm.includes("coa") ||
    norm.includes("mense")
  ) {
    return { intent: "document_query", agentCode: "document_assistant", confidence: 94 };
  }

  // RFQ & Quotes
  if (
    norm.includes("rfq") ||
    norm.includes("teklif") ||
    norm.includes("talep") ||
    norm.includes("moq") ||
    norm.includes("fiyat ver")
  ) {
    return { intent: "rfq_quote_query", agentCode: "procurement_rfq_agent", confidence: 94 };
  }

  // Production / capacity / delay / schedule / sample
  if (
    norm.includes("kapasite") ||
    norm.includes("dolu") ||
    norm.includes("fabrika") ||
    norm.includes("hat")
  ) {
    return { intent: "capacity_query", agentCode: "production_planning_agent", confidence: 95 };
  }

  if (
    norm.includes("gecik") ||
    norm.includes("termin") ||
    norm.includes("sapma") ||
    norm.includes("risk")
  ) {
    return { intent: "delay_query", agentCode: "production_planning_agent", confidence: 94 };
  }

  if (
    norm.includes("uretim") ||
    norm.includes("siparis") ||
    norm.includes("bitmesi gereken") ||
    norm.includes("wip") ||
    norm.includes("numune")
  ) {
    return { intent: "production_orders_query", agentCode: "production_planning_agent", confidence: 91 };
  }

  // Performance
  if (
    norm.includes("performans") ||
    norm.includes("skor") ||
    norm.includes("puan") ||
    norm.includes("teslimat orani") ||
    norm.includes("degerlendirme")
  ) {
    return { intent: "performance_query", agentCode: "supplier_performance_agent", confidence: 92 };
  }

  // Daily tasks / today summary
  if (
    norm.includes("bugun") ||
    norm.includes("gorev") ||
    norm.includes("yapmam gereken") ||
    norm.includes("tamamlamam") ||
    norm.includes("ozet") ||
    norm.includes("ne var") ||
    norm.includes("durum")
  ) {
    return { intent: "daily_tasks_summary", agentCode: "manufacturer_assistant", confidence: 92 };
  }

  // Knowledge base / procedure question
  if (
    norm.includes("nasil") ||
    norm.includes("prosedur") ||
    norm.includes("kural") ||
    norm.includes("yardim") ||
    norm.includes("nedir") ||
    norm.includes("eximera")
  ) {
    return { intent: "knowledge_search", agentCode: "manufacturer_assistant", confidence: 86 };
  }

  // Respect explicit agent if chosen
  const fallbackByAgent: Record<string, string> = {
    production_planning_agent: "production_orders_query",
    procurement_rfq_agent: "rfq_quote_query",
    quality_management_agent: "quality_query",
    document_assistant: "document_query",
    packaging_assistant: "packaging_query",
    finance_assistant: "finance_query",
    supplier_performance_agent: "performance_query",
  };
  if (fallbackByAgent[requestedAgent]) {
    return { intent: fallbackByAgent[requestedAgent], agentCode: requestedAgent, confidence: 78 };
  }

  return { intent: "daily_tasks_summary", agentCode: "manufacturer_assistant", confidence: 76 };
}

const AGENT_LABELS: Record<string, string> = {
  manufacturer_assistant: "Genel Üretici Asistanı",
  production_planning_agent: "Üretim Planlama Ajanı",
  procurement_rfq_agent: "RFQ & Teklif Ajanı",
  quality_management_agent: "Kalite Yönetimi Ajanı",
  document_assistant: "Belge & Sertifika Asistanı",
  packaging_assistant: "Paketleme & CBM Asistanı",
  finance_assistant: "Finans & Hakediş Asistanı",
  supplier_performance_agent: "Tedarikçi Performans Asistanı",
};

export async function processTurkishAssistantQuery(
  auth: AuthContext,
  prompt: string,
  requestedAgent = "manufacturer_assistant"
): Promise<AssistantReply> {
  const orgId = auth.organizationId; // STRICT session-derived tenant isolation
  const entities = extractEntities(prompt);
  const detected = detectIntent(prompt, requestedAgent);
  const agentCode = detected.agentCode;
  const agentNameTr = AGENT_LABELS[agentCode] || "EXIMERA AI Asistanı";

  // 0. Security boundary check
  if (detected.intent === "security_boundary") {
    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content:
        "EXIMERA kapalı devre iş modeli (**TEK TEDARİKÇİ – TEK FATURA – TEK MUHATAP – TEK SORUMLULUK**) ve organizasyon izolasyon politikası gereği:\n\n" +
        "• Nihai alıcı firma adı, iletişim bilgileri veya sözleşmeleri,\n" +
        "• EXIMERA satış fiyatı ve kâr marjı bilgileri,\n" +
        "• Diğer üreticilere ait teklif, ürün, sipariş veya finansal kayıtlar\n\n" +
        "Üretici Portalı veritabanında **tutulmaz** ve hiçbir API veya AI asistanı tarafından paylaşılmaz. Yalnızca **" +
        auth.organizationName +
        "** firmasına atanmış EXIMERA kayıtları üzerinden yardımcı olabilirim.",
      explainability: {
        usedData: [`Oturum Organizasyonu: ${auth.organizationCode}`],
        executedRules: ["CLOSED_LOOP_DATA_FILTER", "STRICT_ORG_ISOLATION_POLICY"],
        calculation: "Yasaklı ticari/alıcı anahtar kelime tespiti → erişim engellendi.",
        result: "Veri sızıntısı önlendi (0 hassas kayıt sorgulandı).",
        missingData: [],
        confidencePct: 99,
        recommendedActions: [
          { label: "Siparişlerimi Görüntüle", href: "/uretici/panel/siparisler" },
          { label: "Güvenlik & Entegrasyon Politikası", href: "/uretici/panel/ayarlar" },
        ],
      },
    };
  }

  // 1. Finance Query (RBAC enforced!)
  if (detected.intent === "finance_query") {
    if (!hasPermission(auth.permissions, "finance:read")) {
      return {
        agentCode,
        agentNameTr,
        intent: "rbac_blocked_finance",
        entities,
        content: `Erişim reddedildi: Mevcut rolünüz (**${auth.roleNameTr}**) finans, fatura ve hakediş verilerini görüntüleme yetkisine (\`finance:read\`) sahip değildir. Lütfen firma yöneticiniz veya Finans Müdürü ile iletişime geçin.`,
        explainability: {
          usedData: [`Kullanıcı Rolü: ${auth.roleCode}`],
          executedRules: ["RBAC_FINANCE_GUARD"],
          calculation: `hasPermission('${auth.roleCode}', 'finance:read') === false`,
          result: "Finans verisi yetki nedeniyle gizlendi.",
          missingData: [],
          confidencePct: 100,
          recommendedActions: [{ label: "Genel Bakışa Dön", href: "/uretici/panel/genel-bakis" }],
        },
      };
    }

    const [invoices, milestones] = await Promise.all([
      db.select().from(supplierInvoices).where(eq(supplierInvoices.organizationId, orgId)).orderBy(supplierInvoices.dueDate),
      db.select().from(paymentMilestones).where(eq(paymentMilestones.organizationId, orgId)),
    ]);

    if (invoices.length === 0 && milestones.length === 0) {
      return {
        agentCode,
        agentNameTr,
        intent: detected.intent,
        entities,
        content: "Kayıtlı fatura veya hakediş planı bulunmamaktadır. Veritabanında yeterli finansal kayıt olmadığı için varsayımsal hesaplama üretilmemiştir.",
        explainability: {
          usedData: ["supplier_invoices (0)", "payment_milestones (0)"],
          executedRules: ["NO_HALLUCINATION_EMPTY_CHECK"],
          calculation: "Kayıt sayısı = 0",
          result: "Veri yok.",
          missingData: ["Fatura ve hakediş kaydı"],
          confidencePct: 100,
          recommendedActions: [{ label: "Finans Ekranına Git", href: "/uretici/panel/finans" }],
        },
      };
    }

    const pendingInvoices = invoices.filter((i) => i.status !== "odendi");
    const totalInvoiced = invoices.reduce((s, i) => s + i.amount, 0);
    const totalPaid = invoices.reduce((s, i) => s + i.paidAmount, 0);
    const totalRemaining = totalInvoiced - totalPaid;
    const earnedMilestones = milestones.filter((m) => m.status === "hak_edildi" || m.status === "talep_edildi");

    const lines = pendingInvoices.map((inv) => {
      const rem = inv.amount - inv.paidAmount;
      const d = daysUntil(inv.dueDate);
      const dueTag =
        d === null
          ? inv.dueDate
          : d < 0
            ? `${Math.abs(d)} gün geçmiş (${inv.dueDate})`
            : d <= 15
              ? `yaklaşıyor — ${d} gün kaldı (${inv.dueDate})`
              : `${d} gün kaldı (${inv.dueDate})`;
      const st = STATUS_LABELS_TR[inv.status]?.label ?? inv.status;
      return `• **${inv.invoiceNo}** (${inv.poNumber}): Kalan **${formatCurrency(rem, inv.currency)}** · Vade: ${dueTag} · Durum: ${st}`;
    });

    const content =
      `**${auth.organizationBrand} Finans & Hakediş Özeti**\n\n` +
      `• Toplam Faturalanan: **${formatCurrency(totalInvoiced, "USD")}**\n` +
      `• Ödenen Tutar: **${formatCurrency(totalPaid, "USD")}**\n` +
      `• Bekleyen Alacak: **${formatCurrency(totalRemaining, "USD")}**\n` +
      `• Faturalamaya / Ödemeye Hazır Hakediş Aşaması: **${earnedMilestones.length} adet**\n\n` +
      (lines.length > 0
        ? `**Açık / Vadesi Yaklaşan Faturalar:**\n${lines.join("\n")}\n\n`
        : "Açık faturanız bulunmamaktadır.\n\n") +
      `_Not: AI asistanı kendi başına fatura onaylamaz veya banka transferi başlatmaz; ödeme onayları yalnızca EXIMERA merkezi tarafından yürütülür._`;

    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content,
      explainability: {
        usedData: [`supplier_invoices (${invoices.length} kayıt)`, `payment_milestones (${milestones.length} kayıt)`],
        executedRules: ["RBAC_FINANCE_GUARD", "INVOICE_DUE_CHECK", "HUMAN_ONLY_FINANCIAL_APPROVAL"],
        calculation: `Bekleyen = Toplam(${totalInvoiced.toFixed(2)}) - Ödenen(${totalPaid.toFixed(2)}) = ${totalRemaining.toFixed(2)}`,
        result: `${pendingInvoices.length} açık fatura, ${earnedMilestones.length} hak edilmiş hakediş tespit edildi.`,
        missingData: [],
        confidencePct: detected.confidence,
        recommendedActions: [
          { label: "Finans & Hakediş Ekranı", href: "/uretici/panel/finans" },
          {
            label: "Fatura Takip Görevi Oluştur",
            actionType: "create_task",
            payload: {
              title: "Açık EXIMERA faturalarının vade ve evrak kontrolü",
              module: "finans",
              priority: "yuksek",
            },
          },
        ],
      },
    };
  }

  // 2. Document & Certificate Query
  if (detected.intent === "document_query") {
    const poFilter = typeof entities.poNumber === "string" ? entities.poNumber : null;
    const [docs, oDocs] = await Promise.all([
      db.select().from(manufacturerDocuments).where(eq(manufacturerDocuments.organizationId, orgId)),
      db.select().from(orderDocuments).where(eq(orderDocuments.organizationId, orgId)),
    ]);

    const filteredOrderDocs = poFilter
      ? oDocs.filter((d) => d.poNumber.toUpperCase() === poFilter)
      : oDocs;

    const missingOrderDocs = filteredOrderDocs.filter(
      (d) => d.status === "bekliyor" || d.status === "revizyon_istendi"
    );
    const expiredDocs = docs.filter((d) => {
      const rem = daysUntil(d.expiryDate);
      return d.status === "suresi_doldu" || (rem !== null && rem < 0);
    });
    const critical30 = docs.filter((d) => {
      const rem = daysUntil(d.expiryDate);
      return rem !== null && rem >= 0 && rem <= 30;
    });
    const warning60 = docs.filter((d) => {
      const rem = daysUntil(d.expiryDate);
      return rem !== null && rem > 30 && rem <= 60;
    });
    const missingFirmDocs = docs.filter((d) => d.status === "yuklenmedi" || d.status === "revizyon_istendi");

    const parts: string[] = [
      poFilter
        ? `**${poFilter} Siparişi Evrak Kontrolü**`
        : `**Belge Kasası & Sipariş Evrakları Analizi**`,
    ];

    if (missingOrderDocs.length > 0) {
      parts.push(
        `\n**Eksik / Revizyon Bekleyen Sipariş Evrakları (${missingOrderDocs.length}):**\n` +
          missingOrderDocs
            .map(
              (d) =>
                `• **${d.poNumber}** — ${d.docType} (${d.isMandatory ? "Zorunlu" : "Opsiyonel"}) · Durum: ${STATUS_LABELS_TR[d.status]?.label ?? d.status}${d.dueDate ? ` · Son tarih: ${d.dueDate}` : ""}`
            )
            .join("\n")
      );
    } else if (poFilter) {
      parts.push(`\n${poFilter} için eksik veya revizyon bekleyen evrak tespit edilmedi.`);
    }

    if (!poFilter) {
      if (expiredDocs.length > 0) {
        parts.push(
          `\n**Süresi Dolan Sertifikalar (${expiredDocs.length} — Kritik):**\n` +
            expiredDocs.map((d) => `• **${d.title}** (Son geçerlilik: ${d.expiryDate ?? "—"})`).join("\n")
        );
      }
      if (critical30.length > 0) {
        parts.push(
          `\n**30 Gün İçinde Süresi Dolacaklar (${critical30.length} — Kritik):**\n` +
            critical30.map((d) => `• **${d.title}** — **${daysUntil(d.expiryDate)} gün** kaldı (${d.expiryDate})`).join("\n")
        );
      }
      if (warning60.length > 0) {
        parts.push(
          `\n**60 Gün İçinde Süresi Dolacaklar (${warning60.length} — Uyarı):**\n` +
            warning60.map((d) => `• **${d.title}** — **${daysUntil(d.expiryDate)} gün** kaldı (${d.expiryDate})`).join("\n")
        );
      }
      if (missingFirmDocs.length > 0) {
        parts.push(
          `\n**Eksik Firma Belgeleri (${missingFirmDocs.length}):**\n` +
            missingFirmDocs.map((d) => `• **${d.title}** (${d.categoryNameTr})`).join("\n")
        );
      }
    }

    if (parts.length === 1) {
      parts.push("\nTüm firma belgeleri, sertifikalar ve sipariş evrakları güncel ve eksiksiz görünüyor.");
    }

    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content: parts.join("\n"),
      explainability: {
        usedData: [
          `manufacturer_documents (${docs.length} kayıt)`,
          `order_documents (${filteredOrderDocs.length} kayıt)`,
        ],
        executedRules: ["MISSING_DOCUMENT_WARNING", "CERTIFICATE_EXPIRY_30D", "CERTIFICATE_EXPIRY_60D"],
        calculation: `Süresi dolan=${expiredDocs.length}, ≤30g=${critical30.length}, 31-60g=${warning60.length}, Eksik sipariş evrakı=${missingOrderDocs.length}`,
        result: `${expiredDocs.length + critical30.length + missingOrderDocs.length} öncelikli aksiyon kalemi belirlendi.`,
        missingData: poFilter && filteredOrderDocs.length === 0 ? [`${poFilter} numaralı siparişe ait evrak kaydı bulunamadı`] : [],
        confidencePct: detected.confidence,
        recommendedActions: [
          { label: "Belgelerim & Sertifikalar", href: "/uretici/panel/belgeler" },
          { label: "Sipariş Evraklarını Yükle", href: "/uretici/panel/evraklar" },
          ...(missingOrderDocs.length > 0
            ? [
                {
                  label: "Eksik Evrak Görevi Oluştur",
                  actionType: "create_task",
                  payload: {
                    title: `${missingOrderDocs[0].poNumber} — ${missingOrderDocs[0].docType} evrakını yükle`,
                    module: "evrak",
                    relatedRef: missingOrderDocs[0].poNumber,
                    priority: "yuksek",
                  },
                },
              ]
            : []),
        ],
      },
    };
  }

  // 3. Capacity Query
  if (detected.intent === "capacity_query") {
    const [factories, lines] = await Promise.all([
      db.select().from(manufacturerFactories).where(eq(manufacturerFactories.organizationId, orgId)),
      db.select().from(factoryProductionLines).where(eq(factoryProductionLines.organizationId, orgId)),
    ]);

    const totalMonthly = lines.reduce((s, l) => s + l.monthlyCapacity, 0);
    const totalAllocated = lines.reduce((s, l) => s + l.allocatedCapacity, 0);
    const totalAvailable = Math.max(0, totalMonthly - totalAllocated);
    const avgPct = totalMonthly > 0 ? Math.round((totalAllocated / totalMonthly) * 1000) / 10 : 0;
    const overloaded = lines.filter((l) => l.monthlyCapacity > 0 && l.allocatedCapacity / l.monthlyCapacity >= 0.85);

    const lineText = lines.map((l) => {
      const pct = l.monthlyCapacity > 0 ? Math.round((l.allocatedCapacity / l.monthlyCapacity) * 100) : 0;
      const avail = Math.max(0, l.monthlyCapacity - l.allocatedCapacity);
      return `• **${l.name}** (${l.lineCode}): %${pct} dolu (${formatNumber(l.allocatedCapacity)} / ${formatNumber(l.monthlyCapacity)} ${l.unit} · Boş: ${formatNumber(avail)} ${l.unit})`;
    });

    const content =
      `**Aylık Üretim Kapasitesi Analizi (${factories.length} Tesis · ${lines.length} Hat)**\n\n` +
      `• Toplam Aylık Kapasite: **${formatNumber(totalMonthly)} Ton**\n` +
      `• Mevcut Sipariş Yükü: **${formatNumber(totalAllocated)} Ton (%${avgPct})**\n` +
      `• Kullanılabilir Boş Kapasite: **${formatNumber(totalAvailable)} Ton**\n\n` +
      `**Hat Bazlı Dağılım:**\n${lineText.join("\n")}\n\n` +
      (overloaded.length > 0
        ? `⚠️ **Yüksek Doluluk Uyarısı:** ${overloaded.map((o) => o.name).join(", ")} hattı %85 doluluk eşiğini aşmıştır. Yeni RFQ kabulünde vardiya artışı veya alternatif hat planlaması önerilir.`
        : "✅ Tüm üretim hatları güvenli kapasite bandındadır.");

    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content,
      explainability: {
        usedData: [`manufacturer_factories (${factories.length})`, `factory_production_lines (${lines.length})`],
        executedRules: ["CAPACITY_OVERLOAD_WARNING"],
        calculation: `Doluluk = (${totalAllocated} / ${totalMonthly}) × 100 = %${avgPct}`,
        result: `${overloaded.length} hat %85 üzerinde yoğunlukta.`,
        missingData: lines.length === 0 ? ["Tanımlı üretim hattı kaydı yok"] : [],
        confidencePct: detected.confidence,
        recommendedActions: [
          { label: "Kapasite & What-If Simülatörü", href: "/uretici/panel/kapasite" },
          { label: "Fabrikalarım", href: "/uretici/panel/fabrikalar" },
        ],
      },
    };
  }

  // 4. Delays & Risk Query
  if (detected.intent === "delay_query") {
    const [orders, delays] = await Promise.all([
      db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)),
      db.select().from(productionDelays).where(eq(productionDelays.organizationId, orgId)).orderBy(desc(productionDelays.createdAt)),
    ]);

    const lateOrders = orders.filter((o) => {
      const rem = daysUntil(o.productionEndDate);
      return o.status === "gecikmede" || (rem !== null && rem < 0 && o.progressPct < 100 && o.status !== "tamamlandi");
    });

    const riskOrders = orders.filter((o) => {
      const rem = daysUntil(o.productionEndDate);
      return rem !== null && rem >= 0 && rem <= 10 && o.progressPct < 80 && o.status !== "tamamlandi";
    });

    const content =
      `**Üretim Gecikme & Termin Risk Raporu**\n\n` +
      (lateOrders.length > 0
        ? `🔴 **Gecikme Yaşayan Siparişler (${lateOrders.length}):**\n` +
          lateOrders
            .map(
              (o) =>
                `• **${o.poNumber}** (${o.productName}): Planlanan bitiş **${o.productionEndDate}** · Tamamlanma **%${o.progressPct}** · Aşama: ${o.currentStage}`
            )
            .join("\n") +
          "\n\n"
        : "✅ Planlanan bitiş tarihini aşmış aktif siparişiniz bulunmamaktadır.\n\n") +
      (riskOrders.length > 0
        ? `🟠 **Termin Riski Yüksek (≤10 gün, <%80) Siparişler (${riskOrders.length}):**\n` +
          riskOrders
            .map((o) => `• **${o.poNumber}**: ${daysUntil(o.productionEndDate)} gün kaldı, ilerleme %${o.progressPct}`)
            .join("\n") +
          "\n\n"
        : "") +
      (delays.length > 0
        ? `**Kayıtlı Gecikme Tarihçesi (${delays.length}):**\n` +
          delays
            .slice(0, 4)
            .map((d) => `• **${d.poNumber}** (+${d.delayDays} gün → Yeni tahmini: ${d.estimatedNewEndDate}) · Neden: ${d.reasonDetail}`)
            .join("\n")
        : "");

    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content,
      explainability: {
        usedData: [`purchase_orders (${orders.length})`, `production_delays (${delays.length})`],
        executedRules: ["PRODUCTION_DELAY_WARNING"],
        calculation: `Geciken = ${lateOrders.length} (bitiş < bugün && %<100), Riskli = ${riskOrders.length}`,
        result: `${lateOrders.length} gecikmeli, ${riskOrders.length} riskli sipariş tespit edildi.`,
        missingData: [],
        confidencePct: detected.confidence,
        recommendedActions: [
          { label: "Üretim Takibi & Gecikmeler", href: "/uretici/panel/uretim" },
          ...(lateOrders.length > 0
            ? [
                {
                  label: "EXIMERA Termin Revizyon Taslağı (Onay Gerekir)",
                  actionType: "request_approval",
                  payload: {
                    actionType: "update_delivery_date",
                    titleTr: `${lateOrders[0].poNumber} için EXIMERA'ya yeni termin bildirimi`,
                    descriptionTr: `Geciken ${lateOrders[0].poNumber} siparişi için ek vardiya planı ve güncellenmiş bitiş tarihi teklifi hazırlandı. Kesin termin değişikliği yetkili onayı gerektirir.`,
                    poNumber: lateOrders[0].poNumber,
                  },
                },
              ]
            : []),
        ],
      },
    };
  }

  // 5. Production & Orders Query
  if (detected.intent === "production_orders_query") {
    const poFilter = typeof entities.poNumber === "string" ? entities.poNumber : null;
    const [orders, samples] = await Promise.all([
      db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)).orderBy(purchaseOrders.productionEndDate),
      db.select().from(sampleRecords).where(eq(sampleRecords.organizationId, orgId)),
    ]);

    const scoped = poFilter ? orders.filter((o) => o.poNumber.toUpperCase() === poFilter) : orders;
    const weekScoped =
      entities.timeScope === "bu_hafta"
        ? scoped.filter((o) => {
            const rem = daysUntil(o.productionEndDate);
            return rem !== null && rem <= 7 && o.status !== "tamamlandi";
          })
        : scoped.filter((o) => o.status !== "tamamlandi");

    const pendingSamples = samples.filter((s) => s.status !== "onaylandi" && s.status !== "reddedildi");

    const list = weekScoped.map(
      (o) =>
        `• **${o.poNumber}** — ${o.productName} (${formatNumber(o.quantity)} ${o.unit}) · Aşama: **${o.currentStage} (%${o.progressPct})** · Bitiş: ${o.productionEndDate} · ${STATUS_LABELS_TR[o.status]?.label ?? o.status}`
    );

    const content =
      (entities.timeScope === "bu_hafta"
        ? `**Bu Hafta Üretimi Bitmesi Gereken / Geciken Siparişler (${weekScoped.length})**\n\n`
        : `**Aktif Siparişler ve Üretim (WIP) Durumu (${weekScoped.length})**\n\n`) +
      (list.length > 0 ? list.join("\n") : "Belirtilen kritere uyan aktif sipariş kaydı bulunmamaktadır.") +
      (pendingSamples.length > 0
        ? `\n\n**Numune / Teknik Onay Bekleyenler (${pendingSamples.length}):**\n` +
          pendingSamples.map((s) => `• **${s.sampleCode}** (${s.poNumber}) — ${STATUS_LABELS_TR[s.status]?.label ?? s.status}`).join("\n") +
          "\n_Hatırlatma: Teknik onay alınmadan seri üretim başlatılamaz._"
        : "");

    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content,
      explainability: {
        usedData: [`purchase_orders (${orders.length})`, `sample_records (${samples.length})`],
        executedRules: ["SAMPLE_GATE_BLOCK", "PRODUCTION_DELAY_WARNING"],
        calculation: `Filtrelenen aktif sipariş = ${weekScoped.length}, bekleyen numune = ${pendingSamples.length}`,
        result: `${weekScoped.length} sipariş listelendi.`,
        missingData: poFilter && scoped.length === 0 ? [`${poFilter} kaydı bu organizasyonda bulunamadı`] : [],
        confidencePct: detected.confidence,
        recommendedActions: [
          { label: "Siparişlerim", href: "/uretici/panel/siparisler" },
          { label: "Üretim Planlama & WIP", href: "/uretici/panel/uretim" },
          { label: "Numune Yönetimi", href: "/uretici/panel/numuneler" },
        ],
      },
    };
  }

  // 6. RFQ & Quotes Query
  if (detected.intent === "rfq_quote_query") {
    const [rfqRows, quoteRows] = await Promise.all([
      db.select().from(rfqs).where(eq(rfqs.organizationId, orgId)).orderBy(rfqs.quoteDeadline),
      db.select().from(supplierQuotes).where(eq(supplierQuotes.organizationId, orgId)).orderBy(desc(supplierQuotes.updatedAt)),
    ]);

    const openRfqs = rfqRows.filter((r) => r.status === "bekliyor" || r.status === "teklif_hazirlaniyor" || r.status === "revizyon_istendi");

    const content =
      `**Atanmış RFQ Talepleri ve Teklif Durumu**\n\n` +
      `**Açık / Bekleyen RFQ Talepleri (${openRfqs.length}):**\n` +
      (openRfqs.length > 0
        ? openRfqs
            .map((r) => {
              const d = daysUntil(r.quoteDeadline);
              return `• **${r.rfqCode}** — ${r.productName} (${formatNumber(r.quantity)} ${r.unit}, ${r.requestedIncoterm} ${r.destinationPort}) · Son Teklif: **${r.quoteDeadline}**${d !== null ? ` (${d >= 0 ? `${d} gün` : "süresi geçti"})` : ""}`;
            })
            .join("\n")
        : "Bekleyen RFQ talebiniz bulunmamaktadır.") +
      `\n\n**Verdiğiniz Son Teklifler (${quoteRows.length}):**\n` +
      (quoteRows.length > 0
        ? quoteRows
            .slice(0, 5)
            .map(
              (q) =>
                `• **${q.quoteNo} (v${q.currentVersion})** — ${q.rfqCode}: **${formatCurrency(q.totalAmount, q.currency)}** (Birim: ${formatCurrency(q.unitPrice, q.currency)}) · Durum: **${STATUS_LABELS_TR[q.status]?.label ?? q.status}**`
            )
            .join("\n")
        : "Henüz gönderilmiş teklif kaydı yok.") +
      "\n\n_Hatırlatma: Teklif gönderme işlemi yalnızca yetkili kullanıcı onayı ile gerçekleştirilir._";

    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content,
      explainability: {
        usedData: [`rfqs (${rfqRows.length})`, `supplier_quotes (${quoteRows.length})`],
        executedRules: ["QUOTE_DEADLINE_SOON", "HUMAN_ONLY_QUOTE_SUBMIT"],
        calculation: `Açık RFQ = ${openRfqs.length}, Toplam teklif = ${quoteRows.length}`,
        result: `${openRfqs.length} RFQ teklif/revizyon bekliyor.`,
        missingData: [],
        confidencePct: detected.confidence,
        recommendedActions: [
          { label: "RFQ Taleplerini İncele", href: "/uretici/panel/rfq" },
          { label: "Tekliflerim", href: "/uretici/panel/teklifler" },
        ],
      },
    };
  }

  // 7. Quality & NCR Query
  if (detected.intent === "quality_query") {
    const [inspections, ncrs] = await Promise.all([
      db.select().from(qualityInspections).where(eq(qualityInspections.organizationId, orgId)),
      db.select().from(nonConformityReports).where(eq(nonConformityReports.organizationId, orgId)).orderBy(desc(nonConformityReports.createdAt)),
    ]);

    const openNcrs = ncrs.filter((n) => n.status !== "kapandi");
    const catCount: Record<string, number> = {};
    for (const n of ncrs) {
      catCount[n.defectCategory] = (catCount[n.defectCategory] || 0) + 1;
    }
    const repeated = Object.entries(catCount).filter(([, c]) => c >= 2);
    const totalChecked = inspections.reduce((s, i) => s + i.checkedQty, 0);
    const totalAccepted = inspections.reduce((s, i) => s + i.acceptedQty, 0);
    const passRate = totalChecked > 0 ? Math.round((totalAccepted / totalChecked) * 1000) / 10 : null;

    const content =
      `**İç Kalite & Uygunsuzluk (NCR) Analizi**\n\n` +
      `• Toplam Kalite Kontrol Kaydı: **${inspections.length}**${passRate !== null ? ` (Kabul Oranı: **%${passRate}**)` : ""}\n` +
      `• Toplam NCR Kaydı: **${ncrs.length}** (Açık: **${openNcrs.length}**)\n\n` +
      (repeated.length > 0
        ? `⚠️ **Tekrarlanan Hata Kategorileri:** ${repeated.map(([k, v]) => `**${k}** (${v} kez)`).join(", ")}\n\n`
        : "ℹ️ Kayıtlarda tekrarlanan aynı kategoride kritik hata kümelenmesi tespit edilmedi.\n\n") +
      (openNcrs.length > 0
        ? `**Açık NCR / CAPA Kayıtları:**\n` +
          openNcrs
            .map(
              (n) =>
                `• **${n.ncrNumber}** (${n.poNumber} · ${n.defectCategory}): ${n.description} · Termin: ${n.dueDate} · Sorumlu: ${n.ownerName}`
            )
            .join("\n")
        : "✅ Açık uygunsuzluk kaydınız bulunmamaktadır.");

    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content,
      explainability: {
        usedData: [`quality_inspections (${inspections.length})`, `non_conformity_reports (${ncrs.length})`],
        executedRules: ["NCR_REPEAT_ALERT", "HUMAN_ONLY_NCR_CLOSE"],
        calculation: passRate !== null ? `Kabul oranı = (${totalAccepted} / ${totalChecked}) × 100 = %${passRate}` : "Kontrol miktarı yok",
        result: `${openNcrs.length} açık NCR, ${repeated.length} tekrarlanan kategori.`,
        missingData: inspections.length === 0 ? ["Kalite kontrol kaydı bulunamadı"] : [],
        confidencePct: detected.confidence,
        recommendedActions: [{ label: "Kalite Yönetimi & NCR", href: "/uretici/panel/kalite" }],
      },
    };
  }

  // 8. Packaging & CBM Calculator
  if (detected.intent === "packaging_query") {
    const dims = entities.dimensionsCm as [number, number, number] | undefined;
    const count = (entities.cartonCount as number | undefined) ?? 1;
    const plans = await db.select().from(packagingPlans).where(eq(packagingPlans.organizationId, orgId));

    let calcText = "";
    let calcFormula = "Kayıtlı paketleme planları özetlendi.";
    if (dims) {
      const unitCbm = (dims[0] * dims[1] * dims[2]) / 1_000_000;
      const totalCbm = unitCbm * count;
      calcText =
        `**Anlık CBM Hesaplaması**\n` +
        `• Koli Ölçüsü: **${dims[0]} × ${dims[1]} × ${dims[2]} cm**\n` +
        `• 1 Koli Hacmi: **${unitCbm.toFixed(4)} m³ (CBM)**\n` +
        `• ${count} Koli Toplam Hacim: **${totalCbm.toFixed(3)} CBM**\n` +
        `• Tahmini 20'DC Konteyner (~28 CBM kullanılabilir): **${Math.ceil(totalCbm / 28)} adet** | 40'HC (~68 CBM): **${Math.ceil(totalCbm / 68)} adet**\n\n`;
      calcFormula = `(${dims[0]} × ${dims[1]} × ${dims[2]}) / 1.000.000 × ${count} = ${totalCbm.toFixed(3)} CBM`;
    }

    const pendingLabel = plans.filter((p) => !p.eximeraLabelApproved);
    const content =
      calcText +
      `**Kayıtlı Paketleme Planları (${plans.length})**\n` +
      (plans.length > 0
        ? plans
            .map(
              (p) =>
                `• **${p.poNumber}** (${p.productCode}): ${p.cartonCount} koli, ${p.palletCount} palet · Net/Brüt: ${formatNumber(p.netWeightKg)}/${formatNumber(p.grossWeightKg)} kg · **${p.totalCbm.toFixed(2)} CBM** · EXIMERA Etiket: ${p.eximeraLabelApproved ? "✅ Onaylı" : "⏳ Onay Bekliyor"}`
            )
            .join("\n")
        : "Henüz paketleme planı oluşturulmamıştır.") +
      (pendingLabel.length > 0
        ? "\n\n_Not: EXIMERA onayı olmadan zorunlu etiketleme aşaması tamamlanmış sayılmaz. Yasal menşe bilgileri korunmalıdır._"
        : "");

    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content,
      explainability: {
        usedData: [`packaging_plans (${plans.length})`],
        executedRules: ["EXIMERA_LABEL_APPROVAL_GATE"],
        calculation: calcFormula,
        result: `${pendingLabel.length} paketleme planı EXIMERA etiket onayı bekliyor.`,
        missingData: [],
        confidencePct: detected.confidence,
        recommendedActions: [
          { label: "Paketleme & Etiket Üretici", href: "/uretici/panel/paketleme" },
        ],
      },
    };
  }

  // 9. Performance Scorecard
  if (detected.intent === "performance_query") {
    const [criteria, scores] = await Promise.all([
      db.select().from(performanceCriteria).orderBy(performanceCriteria.orderNo),
      db.select().from(performanceScores).where(eq(performanceScores.organizationId, orgId)),
    ]);

    const scoreMap = new Map(scores.map((s) => [s.criterionCode, s]));
    let weightedSum = 0;
    let activeWeight = 0;
    const missing: string[] = [];
    const lines: string[] = [];

    for (const c of criteria) {
      const sc = scoreMap.get(c.code);
      if (sc && sc.score !== null && sc.sampleSize > 0) {
        weightedSum += (sc.score / 100) * c.weight;
        activeWeight += c.weight;
        lines.push(`• ${c.nameTr} (Ağırlık %${c.weight}): **${sc.score.toFixed(1)} / 100** (${sc.sampleSize} ölçüm)`);
      } else {
        missing.push(c.nameTr);
        lines.push(`• ${c.nameTr} (Ağırlık %${c.weight}): _Yeterli veri yok (varsayımsal puan üretilmedi)_`);
      }
    }

    const normalizedScore = activeWeight > 0 ? Math.round((weightedSum / activeWeight) * 1000) / 10 : null;
    const content =
      `**${auth.organizationBrand} — EXIMERA Performans Skor Kartı**\n\n` +
      (normalizedScore !== null
        ? `• Genel Ağırlıklı Skor: **${normalizedScore} / 100** (Değerlendirilen ağırlık: %${activeWeight}/100)\n\n`
        : "• Henüz yeterli ölçüm verisi olmadığı için genel skor hesaplanmadı.\n\n") +
      lines.join("\n");

    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content,
      explainability: {
        usedData: [`performance_criteria (${criteria.length})`, `performance_scores (${scores.length})`],
        executedRules: ["NO_SYNTHETIC_SCORE_RULE"],
        calculation: activeWeight > 0 ? `(${weightedSum.toFixed(2)} / ${activeWeight}) × 100 = ${normalizedScore}` : "Aktif ağırlık = 0",
        result: normalizedScore !== null ? `Skor: ${normalizedScore}/100` : "Yetersiz veri",
        missingData: missing,
        confidencePct: activeWeight === 100 ? 96 : 84,
        recommendedActions: [{ label: "Firma Profili & Skor Kartı", href: "/uretici/panel/firma" }],
      },
    };
  }

  // 10. Knowledge Base Search
  if (detected.intent === "knowledge_search") {
    const kbDocs = await db.select().from(aiKnowledgeDocuments).where(eq(aiKnowledgeDocuments.isActive, true));
    const normPrompt = normalizeTr(prompt);
    const tokens = normPrompt.split(" ").filter((t) => t.length >= 3);

    const ranked = kbDocs
      .map((doc) => {
        const hay = normalizeTr(`${doc.titleTr} ${doc.contentTr} ${(doc.keywords || []).join(" ")}`);
        const hits = tokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
        return { doc, hits };
      })
      .filter((r) => r.hits > 0)
      .sort((a, b) => b.hits - a.hits);

    const top = ranked.slice(0, 2);
    const content =
      top.length > 0
        ? `**EXIMERA Üretici Bilgi Tabanı Sonuçları**\n\n` +
          top.map((t) => `**${t.doc.titleTr}** (${t.doc.category} · v${t.doc.versionNo})\n${t.doc.contentTr}`).join("\n\n---\n\n")
        : "Sorunuzla doğrudan eşleşen bir EXIMERA prosedür dokümanı bulunamadı. Görevleriniz, siparişleriniz, belgeleriniz, RFQ talepleriniz, kapasite veya finans durumunuz hakkında soru sorabilirsiniz.";

    return {
      agentCode,
      agentNameTr,
      intent: detected.intent,
      entities,
      content,
      explainability: {
        usedData: [`ai_knowledge_documents (${kbDocs.length} taranan, ${top.length} eşleşen)`],
        executedRules: ["KB_TURKISH_TOKEN_MATCH"],
        calculation: `Anahtar kelime sayısı: ${tokens.length}, en yüksek eşleşme: ${top[0]?.hits ?? 0}`,
        result: top.length > 0 ? top.map((t) => t.doc.code).join(", ") : "Eşleşme yok",
        missingData: top.length === 0 ? ["İlgili prosedür kaydı"] : [],
        confidencePct: top.length > 0 ? 88 : 60,
        recommendedActions: [{ label: "Bilgi Tabanını Aç", href: "/uretici/panel/ai?tab=kb" }],
      },
    };
  }

  // 11. Default: Daily Tasks & Executive Summary
  const [openTasks, activeOrders, openRfqs, missingDocs, activeAlerts, activeProducts] = await Promise.all([
    db.select().from(tasks).where(and(eq(tasks.organizationId, orgId))).orderBy(tasks.dueDate),
    db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)),
    db.select().from(rfqs).where(eq(rfqs.organizationId, orgId)),
    db.select().from(orderDocuments).where(eq(orderDocuments.organizationId, orgId)),
    db.select().from(aiAlerts).where(and(eq(aiAlerts.organizationId, orgId), eq(aiAlerts.status, "aktif"))),
    db.select().from(products).where(eq(products.organizationId, orgId)),
  ]);

  const pendingTasks = openTasks.filter((t) => t.status !== "tamamlandi");
  const delayed = activeOrders.filter((o) => o.status === "gecikmede");
  const waitingRfqs = openRfqs.filter((r) => r.status === "bekliyor" || r.status === "revizyon_istendi");
  const reqMissing = missingDocs.filter((d) => d.status === "bekliyor" || d.status === "revizyon_istendi");

  const content =
    `**Merhaba ${auth.fullName}, bugünkü öncelikli iş özetiniz:**\n\n` +
    `• Açık Görev: **${pendingTasks.length}** | Aktif AI Uyarısı: **${activeAlerts.length}**\n` +
    `• Bekleyen RFQ: **${waitingRfqs.length}** | Geciken Üretim: **${delayed.length}**\n` +
    `• Eksik Sipariş Evrakı: **${reqMissing.length}** | Katalog Ürünü: **${activeProducts.length}**\n\n` +
    (pendingTasks.length > 0
      ? `**Tamamlamanız Gereken Öncelikli Görevler:**\n` +
        pendingTasks
          .slice(0, 5)
          .map((t) => `• **[${t.priority.toUpperCase()}]** ${t.title} ${t.relatedRef ? `(${t.relatedRef})` : ""} — Son tarih: ${t.dueDate}`)
          .join("\n")
      : "✅ Açık göreviniz bulunmamaktadır.");

  return {
    agentCode: "manufacturer_assistant",
    agentNameTr: AGENT_LABELS.manufacturer_assistant,
    intent: "daily_tasks_summary",
    entities,
    content,
    explainability: {
      usedData: [
        `tasks (${pendingTasks.length} açık)`,
        `purchase_orders (${activeOrders.length})`,
        `rfqs (${waitingRfqs.length} bekleyen)`,
        `order_documents (${reqMissing.length} eksik)`,
        `ai_alerts (${activeAlerts.length} aktif)`,
      ],
      executedRules: ["DAILY_PRIORITY_RANKING"],
      calculation: `Öncelik sıralaması: dueDate ASC, aktif uyarı=${activeAlerts.length}`,
      result: `${pendingTasks.length} açık görev özetlendi.`,
      missingData: [],
      confidencePct: detected.confidence,
      recommendedActions: [
        { label: "Görevlerime Git", href: "/uretici/panel/gorevler" },
        { label: "RFQ Talepleri", href: "/uretici/panel/rfq" },
        { label: "Kuralları Çalıştır", actionType: "run_rules" },
      ],
    },
  };
}

// Live Rule Engine Executor (Section 24.1)
export async function runRulesForOrganization(organizationId: string, executedBy: string) {
  const activeRules = await db
    .select()
    .from(aiRules)
    .where(eq(aiRules.isActive, true))
    .orderBy(aiRules.priority);

  const [orders, oDocs, firmDocs, lines, ncrs, rfqRows, samples] = await Promise.all([
    db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, organizationId)),
    db.select().from(orderDocuments).where(eq(orderDocuments.organizationId, organizationId)),
    db.select().from(manufacturerDocuments).where(eq(manufacturerDocuments.organizationId, organizationId)),
    db.select().from(factoryProductionLines).where(eq(factoryProductionLines.organizationId, organizationId)),
    db.select().from(nonConformityReports).where(eq(nonConformityReports.organizationId, organizationId)),
    db.select().from(rfqs).where(eq(rfqs.organizationId, organizationId)),
    db.select().from(sampleRecords).where(eq(sampleRecords.organizationId, organizationId)),
  ]);

  // Clear previous active alerts regenerated by rule engine so counts remain accurate & idempotent
  await db
    .delete(aiAlerts)
    .where(and(eq(aiAlerts.organizationId, organizationId), eq(aiAlerts.status, "aktif")));

  const summary: { ruleCode: string; nameTr: string; matchedCount: number; findings: string[] }[] = [];

  for (const rule of activeRules) {
    const findings: string[] = [];

    if (rule.conditionType === "production_delay") {
      for (const o of orders) {
        const rem = daysUntil(o.productionEndDate);
        if (o.status === "gecikmede" || (rem !== null && rem < 0 && o.progressPct < 100 && o.status !== "tamamlandi")) {
          const msg = `${o.poNumber} (${o.productName}): Planlanan bitiş ${o.productionEndDate}, tamamlanma %${o.progressPct}`;
          findings.push(msg);
          await db.insert(aiAlerts).values({
            id: generateId("aial"),
            organizationId,
            ruleCode: rule.code,
            severity: rule.severity,
            titleTr: `Üretim Gecikme Uyarısı: ${o.poNumber}`,
            detailTr: msg,
            relatedRef: o.poNumber,
            linkUrl: "/uretici/panel/uretim",
            status: "aktif",
          });
        }
      }
    } else if (rule.conditionType === "missing_order_doc") {
      for (const d of oDocs) {
        if (d.isMandatory && (d.status === "bekliyor" || d.status === "revizyon_istendi")) {
          const msg = `${d.poNumber} için zorunlu "${d.docType}" belgesi eksik (${STATUS_LABELS_TR[d.status]?.label ?? d.status}).`;
          findings.push(msg);
          await db.insert(aiAlerts).values({
            id: generateId("aial"),
            organizationId,
            ruleCode: rule.code,
            severity: rule.severity,
            titleTr: `Eksik Sipariş Evrakı: ${d.docType}`,
            detailTr: msg,
            relatedRef: d.poNumber,
            linkUrl: "/uretici/panel/evraklar",
            status: "aktif",
          });
        }
      }
    } else if (rule.conditionType === "cert_expiry_30") {
      const limit = rule.thresholdValue ?? 30;
      for (const d of firmDocs) {
        const rem = daysUntil(d.expiryDate);
        if (rem !== null && rem <= limit) {
          const msg =
            rem < 0
              ? `${d.title} süresi ${Math.abs(rem)} gün önce doldu (${d.expiryDate}). Zorunlu bağlı ürünler etkilenebilir.`
              : `${d.title} geçerlilik süresine ${rem} gün kaldı (${d.expiryDate}).`;
          findings.push(msg);
          await db.insert(aiAlerts).values({
            id: generateId("aial"),
            organizationId,
            ruleCode: rule.code,
            severity: "kritik",
            titleTr: rem < 0 ? `Süresi Dolan Sertifika: ${d.title}` : `Kritik Sertifika Yenileme (${rem} gün): ${d.title}`,
            detailTr: msg,
            relatedRef: d.documentNo || d.title,
            linkUrl: "/uretici/panel/belgeler",
            status: "aktif",
          });
        }
      }
    } else if (rule.conditionType === "cert_expiry_60") {
      const limit = rule.thresholdValue ?? 60;
      for (const d of firmDocs) {
        const rem = daysUntil(d.expiryDate);
        if (rem !== null && rem > 30 && rem <= limit) {
          const msg = `${d.title} geçerlilik süresine ${rem} gün kaldı (${d.expiryDate}). Yenileme planlayın.`;
          findings.push(msg);
          await db.insert(aiAlerts).values({
            id: generateId("aial"),
            organizationId,
            ruleCode: rule.code,
            severity: "uyari",
            titleTr: `Sertifika Süresi Yaklaşıyor (${rem} gün): ${d.title}`,
            detailTr: msg,
            relatedRef: d.documentNo || d.title,
            linkUrl: "/uretici/panel/belgeler",
            status: "aktif",
          });
        }
      }
    } else if (rule.conditionType === "capacity_overload") {
      const pctLimit = rule.thresholdValue ?? 85;
      for (const l of lines) {
        const pct = l.monthlyCapacity > 0 ? Math.round((l.allocatedCapacity / l.monthlyCapacity) * 100) : 0;
        if (pct >= pctLimit) {
          const msg = `${l.name} (${l.lineCode}) doluluk oranı %${pct} (${l.allocatedCapacity}/${l.monthlyCapacity} ${l.unit}).`;
          findings.push(msg);
          await db.insert(aiAlerts).values({
            id: generateId("aial"),
            organizationId,
            ruleCode: rule.code,
            severity: rule.severity,
            titleTr: `Kapasite Yoğunluğu: ${l.name} (%${pct})`,
            detailTr: msg,
            relatedRef: l.lineCode,
            linkUrl: "/uretici/panel/kapasite",
            status: "aktif",
          });
        }
      }
    } else if (rule.conditionType === "sample_gate_block") {
      for (const s of samples) {
        if (s.status === "revizyon_istendi" || s.status === "hazirlaniyor") {
          const msg = `${s.poNumber} — Numune ${s.sampleCode} (${STATUS_LABELS_TR[s.status]?.label ?? s.status}). Teknik onay öncesi seri üretim kilitli.`;
          findings.push(msg);
          await db.insert(aiAlerts).values({
            id: generateId("aial"),
            organizationId,
            ruleCode: rule.code,
            severity: rule.severity,
            titleTr: `Numune Onayı Bekleniyor: ${s.poNumber}`,
            detailTr: msg,
            relatedRef: s.poNumber,
            linkUrl: "/uretici/panel/numuneler",
            status: "aktif",
          });
        }
      }
    } else if (rule.conditionType === "ncr_open_critical") {
      for (const n of ncrs) {
        if (n.status !== "kapandi" && (n.severity === "yuksek" || n.severity === "kritik")) {
          const msg = `${n.ncrNumber} (${n.poNumber}) — ${n.defectCategory}, önem: ${n.severity.toUpperCase()}, termin: ${n.dueDate}.`;
          findings.push(msg);
          await db.insert(aiAlerts).values({
            id: generateId("aial"),
            organizationId,
            ruleCode: rule.code,
            severity: "kritik",
            titleTr: `Açık Kritik Uygunsuzluk: ${n.ncrNumber}`,
            detailTr: msg,
            relatedRef: n.ncrNumber,
            linkUrl: "/uretici/panel/kalite",
            status: "aktif",
          });
        }
      }
    } else if (rule.conditionType === "quote_deadline_soon") {
      const daysLimit = rule.thresholdValue ?? 5;
      for (const r of rfqRows) {
        const rem = daysUntil(r.quoteDeadline);
        if ((r.status === "bekliyor" || r.status === "revizyon_istendi") && rem !== null && rem <= daysLimit) {
          const msg = `${r.rfqCode} (${r.productName}) son teklif tarihi ${r.quoteDeadline} (${rem >= 0 ? `${rem} gün kaldı` : "süresi geçti"}).`;
          findings.push(msg);
          await db.insert(aiAlerts).values({
            id: generateId("aial"),
            organizationId,
            ruleCode: rule.code,
            severity: rule.severity,
            titleTr: `Yaklaşan RFQ Son Tarihi: ${r.rfqCode}`,
            detailTr: msg,
            relatedRef: r.rfqCode,
            linkUrl: "/uretici/panel/rfq",
            status: "aktif",
          });
        }
      }
    }

    await db.insert(aiRuleExecutions).values({
      id: generateId("airex"),
      organizationId,
      ruleCode: rule.code,
      ruleVersion: rule.versionNo,
      matchedCount: findings.length,
      findings,
      status: "basarili",
      executedBy,
    });

    summary.push({
      ruleCode: rule.code,
      nameTr: rule.nameTr,
      matchedCount: findings.length,
      findings,
    });
  }

  return summary;
}

export async function createPendingApproval(params: {
  organizationId: string;
  agentCode: string;
  actionType: string;
  titleTr: string;
  descriptionTr: string;
  payload: Record<string, unknown>;
  requestedBy: string;
}) {
  const id = generateId("aiap");
  await db.insert(aiActionApprovals).values({
    id,
    organizationId: params.organizationId,
    agentCode: params.agentCode,
    actionType: params.actionType,
    titleTr: params.titleTr,
    descriptionTr: params.descriptionTr,
    payload: params.payload,
    requiresHumanApproval: true,
    status: "onay_bekliyor",
    requestedBy: params.requestedBy,
  });
  return id;
}
