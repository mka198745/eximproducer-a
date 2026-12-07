import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { requireAuth } from "@/lib/auth/session";

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "notifications:read");
  if ("error" in guard) return guard.error;

  const items = await db
    .select()
    .from(notifications)
    .where(eq(notifications.organizationId, guard.auth.organizationId))
    .orderBy(desc(notifications.createdAt));

  return NextResponse.json({
    notifications: items,
    unreadCount: items.filter((n) => !n.isRead).length,
  });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "notifications:read");
  if ("error" in guard) return guard.error;
  const body = await req.json().catch(() => ({}));

  if (body?.markAll) {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.organizationId, guard.auth.organizationId));
    return NextResponse.json({ ok: true });
  }

  if (body?.id) {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.id, String(body.id)),
          eq(notifications.organizationId, guard.auth.organizationId)
        )
      );
  }
  return NextResponse.json({ ok: true });
}
