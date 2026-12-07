import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { announcements, conversations, messages, tasks } from "@/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";

const taskSchema = z.object({
  type: z.literal("task"),
  title: z.string().trim().min(3),
  description: z.string().trim().default(""),
  module: z.string().trim().default("genel"),
  relatedRef: z.string().trim().default(""),
  priority: z.enum(["dusuk", "orta", "yuksek", "kritik"]).default("orta"),
  assignedToName: z.string().trim().default(""),
  dueDate: z.string().min(8),
});

const convSchema = z.object({
  type: z.literal("conversation"),
  channelType: z.enum(["siparis", "rfq", "teknik_revizyon", "evrak", "destek", "toplanti_notu"]),
  relatedRef: z.string().trim().default(""),
  subject: z.string().trim().min(3),
  body: z.string().trim().min(2),
});

const msgSchema = z.object({
  type: z.literal("message"),
  conversationId: z.string().min(1),
  body: z.string().trim().min(1),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "tasks:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [taskRows, convRows, msgRows, annRows] = await Promise.all([
    db.select().from(tasks).where(eq(tasks.organizationId, orgId)).orderBy(tasks.dueDate),
    db.select().from(conversations).where(eq(conversations.organizationId, orgId)).orderBy(desc(conversations.lastMessageAt)),
    db.select().from(messages).where(eq(messages.organizationId, orgId)).orderBy(messages.createdAt),
    db.select().from(announcements).where(eq(announcements.isActive, true)).orderBy(desc(announcements.publishedAt)),
  ]);

  const msgMap = new Map<string, typeof msgRows>();
  for (const m of msgRows) {
    const arr = msgMap.get(m.conversationId) ?? [];
    arr.push(m);
    msgMap.set(m.conversationId, arr);
  }

  return NextResponse.json({
    tasks: taskRows,
    conversations: convRows.map((c) => ({ ...c, messages: msgMap.get(c.id) ?? [] })),
    announcements: annRows,
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);

  if (body?.type === "conversation") {
    const guard = await requireAuth(req, "messages:write");
    if ("error" in guard) return guard.error;
    const { auth } = guard;
    const parsed = convSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Konu ve mesaj metni zorunludur." }, { status: 400 });

    const convId = generateId("conv");
    await db.insert(conversations).values({
      id: convId,
      organizationId: auth.organizationId,
      channelType: parsed.data.channelType,
      relatedRef: parsed.data.relatedRef,
      subject: parsed.data.subject,
      eximeraCounterpart: "EXIMERA Tedarik Operasyon Masası",
      status: "acik",
    });
    await db.insert(messages).values({
      id: generateId("msg"),
      organizationId: auth.organizationId,
      conversationId: convId,
      senderSide: "uretici",
      senderName: auth.fullName,
      senderRole: auth.roleNameTr,
      body: parsed.data.body,
    });
    return NextResponse.json({ ok: true, id: convId }, { status: 201 });
  }

  if (body?.type === "message") {
    const guard = await requireAuth(req, "messages:write");
    if ("error" in guard) return guard.error;
    const { auth } = guard;
    const parsed = msgSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Mesaj boş olamaz." }, { status: 400 });

    const [conv] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, parsed.data.conversationId), eq(conversations.organizationId, auth.organizationId)))
      .limit(1);
    if (!conv) return NextResponse.json({ error: "Yazışma bulunamadı." }, { status: 404 });

    const msgId = generateId("msg");
    await db.insert(messages).values({
      id: msgId,
      organizationId: auth.organizationId,
      conversationId: conv.id,
      senderSide: "uretici",
      senderName: auth.fullName,
      senderRole: auth.roleNameTr,
      body: parsed.data.body,
    });
    await db
      .update(conversations)
      .set({ lastMessageAt: new Date(), status: "acik" })
      .where(eq(conversations.id, conv.id));

    return NextResponse.json({ ok: true, id: msgId }, { status: 201 });
  }

  const guard = await requireAuth(req, "tasks:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const parsed = taskSchema.safeParse({ ...body, type: "task" });
  if (!parsed.success) return NextResponse.json({ error: "Görev başlığı ve tarih zorunludur." }, { status: 400 });

  const id = generateId("tsk");
  await db.insert(tasks).values({
    id,
    organizationId: auth.organizationId,
    title: parsed.data.title,
    description: parsed.data.description,
    module: parsed.data.module,
    relatedRef: parsed.data.relatedRef,
    priority: parsed.data.priority,
    status: "acik",
    assignedToName: parsed.data.assignedToName || auth.fullName,
    dueDate: parsed.data.dueDate,
    source: "manuel",
  });
  return NextResponse.json({ ok: true, id }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "tasks:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const id = String(body?.id || "");
  const status = String(body?.status || "");
  if (!id || !["acik", "devam_ediyor", "tamamlandi"].includes(status)) {
    return NextResponse.json({ error: "Geçersiz görev durumu." }, { status: 400 });
  }

  const [updated] = await db
    .update(tasks)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(tasks.id, id), eq(tasks.organizationId, auth.organizationId)))
    .returning();
  if (!updated) return NextResponse.json({ error: "Görev bulunamadı." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
