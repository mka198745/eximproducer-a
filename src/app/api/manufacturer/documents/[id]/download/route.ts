import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { manufacturerDocuments, storedFiles } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { readPrivateFile } from "@/lib/storage/files";

// Secure authorized file download — strictly isolated by verified session organizationId!
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireAuth(req, "documents:read");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const { id } = await context.params;

  // Accept either storedFile.id OR manufacturerDocument.id, always verifying org ownership
  let fileRecord = (
    await db
      .select()
      .from(storedFiles)
      .where(and(eq(storedFiles.id, id), eq(storedFiles.organizationId, auth.organizationId)))
      .limit(1)
  )[0];

  if (!fileRecord) {
    const doc = (
      await db
        .select()
        .from(manufacturerDocuments)
        .where(
          and(
            eq(manufacturerDocuments.id, id),
            eq(manufacturerDocuments.organizationId, auth.organizationId)
          )
        )
        .limit(1)
    )[0];

    if (doc?.fileId) {
      fileRecord = (
        await db
          .select()
          .from(storedFiles)
          .where(
            and(
              eq(storedFiles.id, doc.fileId),
              eq(storedFiles.organizationId, auth.organizationId)
            )
          )
          .limit(1)
      )[0];
    }
  }

  if (!fileRecord) {
    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "FILE_DOWNLOAD_DENIED",
      entityType: "stored_file",
      entityId: id,
      ipAddress: getClientIp(req),
      severity: "security",
    });
    return NextResponse.json(
      { error: "Dosya bulunamadı veya bu belgeye erişim yetkiniz yok." },
      { status: 404 }
    );
  }

  const buf = await readPrivateFile(fileRecord.storagePath, auth.organizationId);
  if (!buf) {
    return NextResponse.json({ error: "Dosya depolama alanında bulunamadı." }, { status: 404 });
  }

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "FILE_DOWNLOADED",
    entityType: "stored_file",
    entityId: fileRecord.id,
    ipAddress: getClientIp(req),
    details: { fileName: fileRecord.originalName },
  });

  const safeDownloadName = fileRecord.originalName.replace(/["\r\n]/g, "_");
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": fileRecord.mimeType,
      "Content-Disposition": `attachment; filename="${safeDownloadName}"`,
      "Content-Length": String(buf.byteLength),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
