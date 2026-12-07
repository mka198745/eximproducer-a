import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userSessions } from "@/db/schema";
import { clearSessionCookie, getRequestSession, writeAuditLog } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const auth = await getRequestSession(req);
  if (auth) {
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.id, auth.sessionId));

    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "LOGOUT",
      entityType: "session",
      entityId: auth.sessionId,
    });
  }

  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res, req);
  return res;
}
