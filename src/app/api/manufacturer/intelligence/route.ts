import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  aiActionApprovals,
  aiAgents,
  aiAlerts,
  aiConversations,
  aiKnowledgeDocuments,
  aiMessages,
  aiRuleExecutions,
  aiRules,
  nonConformityReports,
  tasks,
} from "@/db/schema";
import {
  createPendingApproval,
  processTurkishAssistantQuery,
  runRulesForOrganization,
} from "@/intelligence/engine";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";
import { hasPermission } from "@/lib/security/rbac";

const createRuleSchema = z.object({
  action: z.literal("create_rule"),
  code: z.string().trim().min(3),
  nameTr: z.string().trim().min(3),
  module: z.string().trim().min(2),
  conditionDescTr: z.string().trim().min(5),
  conditionType: z.enum([
    "production_delay",
    "missing_order_doc",
    "cert_expiry_30",
    "cert_expiry_60",
    "capacity_overload",
    "sample_gate_block",
    "ncr_open_critical",
    "quote_deadline_soon",
  ]),
  thresholdValue: z.coerce.number().default(0),
  actionDescTr: z.string().trim().min(5),
  severity: z.enum(["bilgi", "uyari", "kritik"]).default("uyari"),
  priority: z.coerce.number().int().min(1).max(100).default(20),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "ai:use");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const orgId = auth.organizationId;

  const [agents, rules, executions, alerts, approvals, kb, convs, recentMsgs] =
    await Promise.all([
      db.select().from(aiAgents).where(eq(aiAgents.isActive, true)),
      db.select().from(aiRules).orderBy(aiRules.priority),
      db.select().from(aiRuleExecutions).where(eq(aiRuleExecutions.organizationId, orgId)).orderBy(desc(aiRuleExecutions.executedAt)).limit(25),
      db.select().from(aiAlerts).where(eq(aiAlerts.organizationId, orgId)).orderBy(desc(aiAlerts.createdAt)),
      db.select().from(aiActionApprovals).where(eq(aiActionApprovals.organizationId, orgId)).orderBy(desc(aiActionApprovals.createdAt)),
      db.select().from(aiKnowledgeDocuments).where(eq(aiKnowledgeDocuments.isActive, true)),
      db.select().from(aiConversations).where(and(eq(aiConversations.organizationId, orgId), eq(aiConversations.userId, auth.userId))).orderBy(desc(aiConversations.updatedAt)).limit(10),
      db.select().from(aiMessages).where(eq(aiMessages.organizationId, orgId)).orderBy(desc(aiMessages.createdAt)).limit(40),
    ]);

  const allowedAgents = agents.filter(
    (a) => !a.requiredPermission || hasPermission(auth.permissions, a.requiredPermission)
  );

  return NextResponse.json({
    agents: allowedAgents,
    allAgentsCount: agents.length,
    rules,
    executions,
    alerts,
    approvals,
    knowledgeBase: kb,
    conversations: convs,
    recentMessages: recentMsgs.reverse(),
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "ai:use");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Geçersiz gövde." }, { status: 400 });

  // 1. Run all active rules against live org data
  if (body.action === "run_rules") {
    const summary = await runRulesForOrganization(auth.organizationId, auth.email);
    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "AI_RULES_EXECUTED",
      entityType: "ai_rules",
      ipAddress: getClientIp(req),
      details: { totalMatched: summary.reduce((s, r) => s + r.matchedCount, 0) },
    });
    return NextResponse.json({ ok: true, summary });
  }

  // 2. Create custom rule (requires ai:rules)
  if (body.action === "create_rule") {
    if (!hasPermission(auth.permissions, "ai:rules")) {
      return NextResponse.json({ error: "Kural oluşturma yetkiniz bulunmamaktadır." }, { status: 403 });
    }
    const parsed = createRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Kural bilgileri hatalı." }, { status: 400 });
    }
    const d = parsed.data;
    const id = generateId("rule");
    await db.insert(aiRules).values({
      id,
      code: d.code.toUpperCase().replace(/[^A-Z0-9_]/g, "_"),
      nameTr: d.nameTr,
      module: d.module,
      conditionDescTr: d.conditionDescTr,
      conditionType: d.conditionType,
      thresholdValue: d.thresholdValue,
      actionDescTr: d.actionDescTr,
      severity: d.severity,
      priority: d.priority,
      versionNo: 1,
      isActive: true,
    });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  }

  // 3. Safe Agentic Action: Create task automatically
  if (body.action === "create_task") {
    if (!hasPermission(auth.permissions, "tasks:write")) {
      return NextResponse.json({ error: "Görev oluşturma yetkiniz yok." }, { status: 403 });
    }
    const p = body.payload || {};
    const id = generateId("tsk");
    const due = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    await db.insert(tasks).values({
      id,
      organizationId: auth.organizationId,
      title: String(p.title || "AI Asistan Görevi"),
      description: String(p.description || "EXIMERA AI Asistanı tarafından gerçek veritabanı analizine göre oluşturuldu."),
      module: String(p.module || "genel"),
      relatedRef: String(p.relatedRef || ""),
      priority: ["dusuk", "orta", "yuksek", "kritik"].includes(String(p.priority)) ? String(p.priority) : "yuksek",
      status: "acik",
      assignedToName: auth.fullName,
      dueDate: due,
      source: "ai_agent",
    });
    return NextResponse.json({ ok: true, id, message: "Görev başarıyla oluşturuldu." }, { status: 201 });
  }

  // 4. Sensitive Agentic Action: Enqueue for mandatory human approval (Section 23.3!)
  if (body.action === "request_approval") {
    const p = body.payload || {};
    const id = await createPendingApproval({
      organizationId: auth.organizationId,
      agentCode: String(body.agentCode || "manufacturer_assistant"),
      actionType: String(p.actionType || "commercial_draft"),
      titleTr: String(p.titleTr || "AI Aksiyon Onay Talebi"),
      descriptionTr: String(p.descriptionTr || "Yetkili kullanıcı onayı gereklidir."),
      payload: p,
      requestedBy: `${auth.fullName} (AI Asistanı)`,
    });
    return NextResponse.json({ ok: true, id, message: "Aksiyon taslağı yetkili onay kuyruğuna eklendi." }, { status: 201 });
  }

  // 5. Natural Language Turkish Query
  const prompt = String(body.prompt || "").trim();
  const agentCode = String(body.agentCode || "manufacturer_assistant");
  if (!prompt) {
    return NextResponse.json({ error: "Lütfen Türkçe bir soru veya komut yazın." }, { status: 400 });
  }

  let conversationId = String(body.conversationId || "");
  if (!conversationId) {
    conversationId = generateId("aicon");
    await db.insert(aiConversations).values({
      id: conversationId,
      organizationId: auth.organizationId,
      userId: auth.userId,
      agentCode,
      title: prompt.slice(0, 60),
    });
  } else {
    const [existingConv] = await db
      .select({ id: aiConversations.id })
      .from(aiConversations)
      .where(and(eq(aiConversations.id, conversationId), eq(aiConversations.organizationId, auth.organizationId)))
      .limit(1);
    if (!existingConv) {
      conversationId = generateId("aicon");
      await db.insert(aiConversations).values({
        id: conversationId,
        organizationId: auth.organizationId,
        userId: auth.userId,
        agentCode,
        title: prompt.slice(0, 60),
      });
    }
  }

  await db.insert(aiMessages).values({
    id: generateId("aimsg"),
    organizationId: auth.organizationId,
    conversationId,
    role: "user",
    agentCode,
    content: prompt,
  });

  const reply = await processTurkishAssistantQuery(auth, prompt, agentCode);
  const assistantMsgId = generateId("aimsg");

  await db.insert(aiMessages).values({
    id: assistantMsgId,
    organizationId: auth.organizationId,
    conversationId,
    role: "assistant",
    agentCode: reply.agentCode,
    content: reply.content,
    intent: reply.intent,
    entities: reply.entities,
    explainability: reply.explainability,
  });

  await db
    .update(aiConversations)
    .set({ updatedAt: new Date() })
    .where(eq(aiConversations.id, conversationId));

  return NextResponse.json({
    ok: true,
    conversationId,
    messageId: assistantMsgId,
    reply,
  });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "ai:use");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const body = await req.json().catch(() => null);

  // Toggle Rule active/inactive
  if (body?.type === "toggle_rule") {
    if (!hasPermission(auth.permissions, "ai:rules")) {
      return NextResponse.json({ error: "Kural düzenleme yetkiniz yok." }, { status: 403 });
    }
    const [rule] = await db.select().from(aiRules).where(eq(aiRules.id, String(body.id || ""))).limit(1);
    if (!rule) return NextResponse.json({ error: "Kural bulunamadı." }, { status: 404 });
    await db
      .update(aiRules)
      .set({
        isActive: typeof body.isActive === "boolean" ? body.isActive : !rule.isActive,
        versionNo: rule.versionNo + 1,
        updatedAt: new Date(),
      })
      .where(eq(aiRules.id, rule.id));
    return NextResponse.json({ ok: true });
  }

  // Approve / Reject pending human-in-the-loop AI action
  if (body?.type === "decide_approval") {
    if (!hasPermission(auth.permissions, "ai:approve")) {
      return NextResponse.json({ error: "AI aksiyon onaylama yetkiniz bulunmamaktadır." }, { status: 403 });
    }
    const decision = body.decision === "onaylandi" ? "onaylandi" : "reddedildi";
    const [item] = await db
      .select()
      .from(aiActionApprovals)
      .where(and(eq(aiActionApprovals.id, String(body.id || "")), eq(aiActionApprovals.organizationId, auth.organizationId)))
      .limit(1);
    if (!item) return NextResponse.json({ error: "Onay kaydı bulunamadı." }, { status: 404 });

    // If approved close_ncr and user has quality:close_ncr, execute cleanly
    let finalStatus = decision;
    if (decision === "onaylandi" && item.actionType === "close_ncr" && item.payload?.ncrNumber) {
      if (hasPermission(auth.permissions, "quality:close_ncr")) {
        await db
          .update(nonConformityReports)
          .set({ status: "kapandi", closedBy: auth.fullName, closedAt: new Date() })
          .where(
            and(
              eq(nonConformityReports.ncrNumber, String(item.payload.ncrNumber)),
              eq(nonConformityReports.organizationId, auth.organizationId)
            )
          );
        finalStatus = "uygulandi";
      }
    }

    await db
      .update(aiActionApprovals)
      .set({ status: finalStatus, decidedBy: auth.fullName, decidedAt: new Date() })
      .where(eq(aiActionApprovals.id, item.id));

    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: `AI_APPROVAL_${finalStatus.toUpperCase()}`,
      entityType: "ai_action_approval",
      entityId: item.id,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ ok: true, status: finalStatus });
  }

  return NextResponse.json({ error: "Geçersiz işlem." }, { status: 400 });
}
