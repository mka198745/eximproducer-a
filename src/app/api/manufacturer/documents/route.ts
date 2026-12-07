import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentVersions, manufacturerDocuments, products, storedFiles } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { daysUntil } from "@/lib/manufacturer-db/adapter";
import { generateId } from "@/lib/security/crypto";
import { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES, savePrivateFile } from "@/lib/storage/files";

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "documents:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [docs, versions, files, prodRows] = await Promise.all([
    db.select().from(manufacturerDocuments).where(eq(manufacturerDocuments.organizationId, orgId)).orderBy(desc(manufacturerDocuments.updatedAt)),
    db.select().from(documentVersions).where(eq(documentVersions.organizationId, orgId)).orderBy(desc(documentVersions.versionNo)),
    db.select().from(storedFiles).where(eq(storedFiles.organizationId, orgId)),
    db.select({ id: products.id, code: products.code, name: products.name, status: products.status }).from(products).where(eq(products.organizationId, orgId)),
  ]);

  const fileMap = new Map(files.map((f) => [f.id, f]));
  const verMap = new Map<string, typeof versions>();
  for (const v of versions) {
    const arr = verMap.get(v.documentId) ?? [];
    arr.push(v);
    verMap.set(v.documentId, arr);
  }

  const enriched = docs.map((d) => {
    const rem = daysUntil(d.expiryDate);
    let expiryAlert: "suresi_doldu" | "kritik_30" | "uyari_60" | "gecerli" | "suresiz" = "suresiz";
    if (rem !== null) {
      if (rem < 0 || d.status === "suresi_doldu") expiryAlert = "suresi_doldu";
      else if (rem <= 30) expiryAlert = "kritik_30";
      else if (rem <= 60) expiryAlert = "uyari_60";
      else expiryAlert = "gecerli";
    }
    const f = d.fileId ? fileMap.get(d.fileId) : undefined;
    return {
      ...d,
      daysRemaining: rem,
      expiryAlert,
      fileName: f?.originalName ?? null,
      fileSizeBytes: f?.sizeBytes ?? null,
      mimeType: f?.mimeType ?? null,
      versions: verMap.get(d.id) ?? [],
    };
  });

  return NextResponse.json({
    documents: enriched,
    products: prodRows,
    summary: {
      total: enriched.length,
      approved: enriched.filter((d) => d.status === "onaylandi").length,
      expired: enriched.filter((d) => d.expiryAlert === "suresi_doldu").length,
      critical30: enriched.filter((d) => d.expiryAlert === "kritik_30").length,
      warning60: enriched.filter((d) => d.expiryAlert === "uyari_60").length,
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "documents:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const contentType = req.headers.get("content-type") || "";
  let title = "";
  let scope = "firma";
  let categoryCode = "diger";
  let categoryNameTr = "Diğer Belge";
  let documentNo = "";
  let issuer = "";
  let issueDate = "";
  let expiryDate = "";
  let isMandatory = false;
  let existingDocId = "";
  let changeNote = "Yeni belge yüklendi";
  let fileId: string | null = null;
  let uploadedFileName = "";

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    title = String(form.get("title") || "").trim();
    scope = String(form.get("scope") || "firma");
    categoryCode = String(form.get("categoryCode") || "iso_sertifika");
    categoryNameTr = String(form.get("categoryNameTr") || "Firma Belgesi");
    documentNo = String(form.get("documentNo") || "").trim();
    issuer = String(form.get("issuer") || "").trim();
    issueDate = String(form.get("issueDate") || "").trim();
    expiryDate = String(form.get("expiryDate") || "").trim();
    isMandatory = form.get("isMandatory") === "true";
    existingDocId = String(form.get("existingDocId") || "").trim();
    changeNote = String(form.get("changeNote") || "Yeni versiyon yüklendi").trim();

    const file = form.get("file");
    if (file && file instanceof File && file.size > 0) {
      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json({ error: "Dosya boyutu en fazla 10 MB olabilir." }, { status: 400 });
      }
      const mime = file.type || "application/octet-stream";
      if (!ALLOWED_MIME_TYPES.has(mime)) {
        return NextResponse.json(
          { error: `Desteklenmeyen dosya türü (${mime}). PDF, PNG, JPG, TXT, CSV, XLSX veya DOCX yükleyin.` },
          { status: 400 }
        );
      }
      const buf = Buffer.from(await file.arrayBuffer());
      const folder = scope === "sertifika" ? "certificates" : scope === "urun" ? "products" : "legal";
      const saved = await savePrivateFile({
        organizationId: auth.organizationId,
        folder,
        originalName: file.name,
        buffer: buf,
      });

      fileId = generateId("file");
      uploadedFileName = file.name;
      await db.insert(storedFiles).values({
        id: fileId,
        organizationId: auth.organizationId,
        folder,
        storagePath: saved.storagePath,
        originalName: file.name,
        mimeType: mime,
        sizeBytes: saved.sizeBytes,
        sha256: saved.sha256,
        uploadedBy: auth.fullName,
      });
    }
  } else {
    const body = await req.json().catch(() => null);
    if (!body) return NextResponse.json({ error: "Geçersiz gövde." }, { status: 400 });
    title = String(body.title || "").trim();
    scope = String(body.scope || "firma");
    categoryCode = String(body.categoryCode || "iso_sertifika");
    categoryNameTr = String(body.categoryNameTr || "Firma Belgesi");
    documentNo = String(body.documentNo || "").trim();
    issuer = String(body.issuer || "").trim();
    issueDate = String(body.issueDate || "").trim();
    expiryDate = String(body.expiryDate || "").trim();
    isMandatory = Boolean(body.isMandatory);
    existingDocId = String(body.existingDocId || "").trim();
    changeNote = String(body.changeNote || "Metadata kaydı").trim();
  }

  // Renewal / New Version of existing document
  if (existingDocId) {
    const [existing] = await db
      .select()
      .from(manufacturerDocuments)
      .where(and(eq(manufacturerDocuments.id, existingDocId), eq(manufacturerDocuments.organizationId, auth.organizationId)))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: "Belge bulunamadı." }, { status: 404 });
    }
    const nextVer = existing.currentVersion + 1;
    await db
      .update(manufacturerDocuments)
      .set({
        currentVersion: nextVer,
        ...(documentNo ? { documentNo } : {}),
        ...(expiryDate ? { expiryDate } : {}),
        ...(fileId ? { fileId } : {}),
        status: "inceleniyor",
        renewalRequested: false,
        updatedAt: new Date(),
      })
      .where(eq(manufacturerDocuments.id, existing.id));

    await db.insert(documentVersions).values({
      id: generateId("dv"),
      organizationId: auth.organizationId,
      documentId: existing.id,
      versionNo: nextVer,
      fileId,
      fileName: uploadedFileName || `v${nextVer}-belge`,
      changeNote,
      uploadedBy: auth.fullName,
    });

    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "DOCUMENT_VERSION_UPLOADED",
      entityType: "manufacturer_document",
      entityId: existing.id,
      ipAddress: getClientIp(req),
      details: { versionNo: nextVer },
    });
    return NextResponse.json({ ok: true, id: existing.id, versionNo: nextVer });
  }

  if (title.length < 3) {
    return NextResponse.json({ error: "Belge başlığı en az 3 karakter olmalıdır." }, { status: 400 });
  }

  const docId = generateId("doc");
  const rem = daysUntil(expiryDate || null);
  const status = rem !== null && rem < 0 ? "suresi_doldu" : "inceleniyor";

  await db.insert(manufacturerDocuments).values({
    id: docId,
    organizationId: auth.organizationId,
    scope,
    categoryCode,
    categoryNameTr,
    title,
    documentNo,
    issuer,
    issueDate: issueDate || null,
    expiryDate: expiryDate || null,
    status,
    isMandatory,
    currentVersion: 1,
    fileId,
  });

  if (fileId) {
    await db.insert(documentVersions).values({
      id: generateId("dv"),
      organizationId: auth.organizationId,
      documentId: docId,
      versionNo: 1,
      fileId,
      fileName: uploadedFileName,
      changeNote: "İlk yükleme",
      uploadedBy: auth.fullName,
    });
  }

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "DOCUMENT_UPLOADED",
    entityType: "manufacturer_document",
    entityId: docId,
    ipAddress: getClientIp(req),
    details: { title, scope, hasFile: Boolean(fileId) },
  });

  return NextResponse.json({ ok: true, id: docId }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "documents:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  if (!body?.id) return NextResponse.json({ error: "Belge ID zorunludur." }, { status: 400 });

  const [updated] = await db
    .update(manufacturerDocuments)
    .set({
      renewalRequested: Boolean(body.renewalRequested ?? true),
      verificationNote: body.note ? String(body.note) : "Yenileme talebi oluşturuldu.",
      updatedAt: new Date(),
    })
    .where(and(eq(manufacturerDocuments.id, String(body.id)), eq(manufacturerDocuments.organizationId, auth.organizationId)))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Belge organizasyonunuzda bulunamadı." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
