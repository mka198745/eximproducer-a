import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { manufacturerContacts } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";

// ---------------------------------------------------------------------------
// Yetkili kişiler (Bölüm 6.3 — onboarding "contacts" adımı)
// GET / POST / PATCH / DELETE — tüm sorgular organization_id ile sınırlıdır.
// ---------------------------------------------------------------------------

const contactSchema = z.object({
  fullName: z.string().trim().min(3, "Ad soyad zorunludur.").max(120),
  title: z.string().trim().min(2, "Unvan zorunludur.").max(120),
  department: z.string().trim().max(80).optional().default("Yönetim"),
  email: z.string().trim().email("Geçerli e-posta girin."),
  phone: z.string().trim().min(7, "Telefon zorunludur.").max(40),
  isPrimary: z.boolean().optional().default(false),
  isAuthorizedSigner: z.boolean().optional().default(false),
});

const patchSchema = contactSchema.partial().extend({ id: z.string().min(1) });
const deleteSchema = z.object({ id: z.string().min(1) });

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "profile:read");
  if ("error" in guard) return guard.error;

  const rows = await db
    .select()
    .from(manufacturerContacts)
    .where(eq(manufacturerContacts.organizationId, guard.auth.organizationId));

  return NextResponse.json({ contacts: rows }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "profile:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Yetkili kişi bilgileri geçersiz." },
      { status: 422 }
    );
  }

  const id = generateId("cnt");
  await db.insert(manufacturerContacts).values({
    id,
    organizationId: auth.organizationId,
    ...parsed.data,
  });

  if (parsed.data.isPrimary) {
    await db
      .update(manufacturerContacts)
      .set({ isPrimary: false })
      .where(
        and(
          eq(manufacturerContacts.organizationId, auth.organizationId),
          ne(manufacturerContacts.id, id)
        )
      );
  }

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "CONTACT_CREATED",
    entityType: "manufacturer_contact",
    entityId: id,
    ipAddress: getClientIp(req),
    details: { email: parsed.data.email, title: parsed.data.title },
  });

  return NextResponse.json({ ok: true, id }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "profile:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Geçersiz güncelleme." }, { status: 422 });
  }

  const { id, ...updates } = parsed.data;
  const [updated] = await db
    .update(manufacturerContacts)
    .set(updates)
    .where(
      and(eq(manufacturerContacts.id, id), eq(manufacturerContacts.organizationId, auth.organizationId))
    )
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Yetkili kişi bulunamadı." }, { status: 404 });
  }

  if (updates.isPrimary) {
    await db
      .update(manufacturerContacts)
      .set({ isPrimary: false })
      .where(
        and(
          eq(manufacturerContacts.organizationId, auth.organizationId),
          ne(manufacturerContacts.id, id)
        )
      );
  }

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "CONTACT_UPDATED",
    entityType: "manufacturer_contact",
    entityId: id,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const guard = await requireAuth(req, "profile:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Kişi ID zorunludur." }, { status: 400 });
  }

  const [deleted] = await db
    .delete(manufacturerContacts)
    .where(
      and(
        eq(manufacturerContacts.id, parsed.data.id),
        eq(manufacturerContacts.organizationId, auth.organizationId)
      )
    )
    .returning({ id: manufacturerContacts.id });

  if (!deleted) {
    return NextResponse.json({ error: "Yetkili kişi bulunamadı." }, { status: 404 });
  }

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "CONTACT_DELETED",
    entityType: "manufacturer_contact",
    entityId: parsed.data.id,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
