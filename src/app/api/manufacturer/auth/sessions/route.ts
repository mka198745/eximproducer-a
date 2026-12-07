import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gt, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userSessions } from "@/db/schema";
import {
  clearSessionCookie,
  getClientIp,
  getRequestSession,
  writeAuditLog,
} from "@/lib/auth/session";
import { logSecurityEvent } from "@/lib/security/events";

// ---------------------------------------------------------------------------
// Kullanıcının kendi aktif oturumları (Bölüm 30 — session güvenliği)
// GET    → oturum listesi (mevcut oturum işaretli)
// DELETE → { id } tek oturum | { others: true } diğerleri | { all: true } tümü
// ---------------------------------------------------------------------------

const revokeSchema = z.object({
  id: z.string().min(1).optional(),
  others: z.boolean().optional(),
  all: z.boolean().optional(),
});

function describeUserAgent(ua: string): string {
  if (!ua) return "Bilinmeyen istemci";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Safari\//.test(ua)
        ? "Safari"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : "Tarayıcı";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Mac OS X/.test(ua)
      ? "macOS"
      : /Android/.test(ua)
        ? "Android"
        : /iPhone|iPad/.test(ua)
          ? "iOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}

export async function GET(req: NextRequest) {
  const auth = await getRequestSession(req);
  if (!auth) {
    return NextResponse.json({ error: "Oturum gerekli.", code: "UNAUTHENTICATED" }, { status: 401 });
  }

  const rows = await db
    .select()
    .from(userSessions)
    .where(
      and(
        eq(userSessions.userId, auth.userId),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, new Date())
      )
    )
    .orderBy(desc(userSessions.createdAt));

  return NextResponse.json(
    {
      currentSessionId: auth.sessionId,
      sessions: rows.map((s) => ({
        id: s.id,
        ipAddress: s.ipAddress ?? "",
        userAgent: s.userAgent ?? "",
        clientLabel: describeUserAgent(s.userAgent ?? ""),
        organizationId: s.organizationId,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        isCurrent: s.id === auth.sessionId,
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(req: NextRequest) {
  const auth = await getRequestSession(req);
  if (!auth) {
    return NextResponse.json({ error: "Oturum gerekli.", code: "UNAUTHENTICATED" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = revokeSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  }

  const now = new Date();
  let revoked = 0;
  let revokedCurrent = false;

  if (parsed.data.all) {
    const rows = await db
      .update(userSessions)
      .set({ revokedAt: now })
      .where(and(eq(userSessions.userId, auth.userId), isNull(userSessions.revokedAt)))
      .returning({ id: userSessions.id });
    revoked = rows.length;
    revokedCurrent = true;
  } else if (parsed.data.others) {
    const rows = await db
      .update(userSessions)
      .set({ revokedAt: now })
      .where(
        and(
          eq(userSessions.userId, auth.userId),
          isNull(userSessions.revokedAt),
          ne(userSessions.id, auth.sessionId)
        )
      )
      .returning({ id: userSessions.id });
    revoked = rows.length;
  } else if (parsed.data.id) {
    const rows = await db
      .update(userSessions)
      .set({ revokedAt: now })
      .where(and(eq(userSessions.id, parsed.data.id), eq(userSessions.userId, auth.userId)))
      .returning({ id: userSessions.id });
    revoked = rows.length;
    revokedCurrent = parsed.data.id === auth.sessionId;
    if (revoked === 0) {
      return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 404 });
    }
  } else {
    return NextResponse.json({ error: "İptal kapsamı belirtilmedi." }, { status: 400 });
  }

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "SESSION_REVOKED",
    entityType: "session",
    entityId: parsed.data.id ?? (parsed.data.all ? "all" : "others"),
    ipAddress: getClientIp(req),
    details: { revoked, scope: parsed.data.all ? "all" : parsed.data.others ? "others" : "single" },
  });
  await logSecurityEvent({
    eventType: "SESSION_REVOKED",
    severity: revokedCurrent ? "warning" : "info",
    organizationId: auth.organizationId,
    userId: auth.userId,
    email: auth.email,
    ipAddress: getClientIp(req),
    details: { revoked, scope: parsed.data.all ? "all" : parsed.data.others ? "others" : "single" },
  });

  const res = NextResponse.json({ ok: true, revoked, signedOut: revokedCurrent });
  if (revokedCurrent) clearSessionCookie(res, req);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
