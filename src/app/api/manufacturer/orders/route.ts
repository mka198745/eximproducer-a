import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  integrationEvents,
  orderDocuments,
  orderStatusHistory,
  paymentMilestones,
  purchaseOrders,
  storedFiles,
} from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";
import { hasPermission } from "@/lib/security/rbac";
import { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES, savePrivateFile } from "@/lib/storage/files";

const orderActionSchema = z.object({
  orderId: z.string().min(1),
  action: z.enum(["onayla", "revizyon_talep", "termin_teyit", "kapasite_yetersiz"]),
  confirmedDeliveryDate: z.string().optional(),
  note: z.string().trim().min(2, "Açıklama zorunludur."),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "orders:read");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const orgId = auth.organizationId;
  const canCommercial = hasPermission(auth.permissions, "orders:commercial");

  const [orders, history, docs, milestones] = await Promise.all([
    db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)).orderBy(desc(purchaseOrders.createdAt)),
    db.select().from(orderStatusHistory).where(eq(orderStatusHistory.organizationId, orgId)).orderBy(desc(orderStatusHistory.createdAt)),
    db.select().from(orderDocuments).where(eq(orderDocuments.organizationId, orgId)).orderBy(orderDocuments.poNumber),
    canCommercial
      ? db.select().from(paymentMilestones).where(eq(paymentMilestones.organizationId, orgId)).orderBy(paymentMilestones.milestoneOrder)
      : Promise.resolve([]),
  ]);

  const histMap = new Map<string, typeof history>();
  for (const h of history) {
    const arr = histMap.get(h.orderId) ?? [];
    arr.push(h);
    histMap.set(h.orderId, arr);
  }
  const docMap = new Map<string, typeof docs>();
  for (const d of docs) {
    const arr = docMap.get(d.orderId) ?? [];
    arr.push(d);
    docMap.set(d.orderId, arr);
  }
  const msMap = new Map<string, typeof milestones>();
  for (const m of milestones) {
    const arr = msMap.get(m.orderId) ?? [];
    arr.push(m);
    msMap.set(m.orderId, arr);
  }

  // Strictly NO end-buyer identity, NO EXIMERA sales price, NO profit margin!
  // Also role-scope unitPurchasePrice / totalContractAmount when user lacks orders:commercial
  return NextResponse.json({
    canCommercial,
    orders: orders.map((o) => ({
      ...o,
      unitPurchasePrice: canCommercial ? o.unitPurchasePrice : null,
      totalContractAmount: canCommercial ? o.totalContractAmount : null,
      history: histMap.get(o.id) ?? [],
      documents: docMap.get(o.id) ?? [],
      milestones: msMap.get(o.id) ?? [],
    })),
    orderDocuments: docs,
  });
}

// Confirm / request revision / confirm delivery / report capacity shortage
export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => null);

  // Order document OCR verification or revision update
  if (body?.type === "verify_ocr") {
    const guard = await requireAuth(req, "order_docs:write");
    if ("error" in guard) return guard.error;
    const { auth } = guard;
    const docId = String(body.docId || "");
    const [updated] = await db
      .update(orderDocuments)
      .set({
        ocrHumanVerified: true,
        ocrVerifiedBy: auth.fullName,
        ...(body.documentNo ? { documentNo: String(body.documentNo) } : {}),
        status: "inceleniyor",
        updatedAt: new Date(),
      })
      .where(and(eq(orderDocuments.id, docId), eq(orderDocuments.organizationId, auth.organizationId)))
      .returning();

    if (!updated) return NextResponse.json({ error: "Evrak bulunamadı." }, { status: 404 });

    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "OCR_HUMAN_VERIFIED",
      entityType: "order_document",
      entityId: docId,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json({ ok: true });
  }

  const guard = await requireAuth(req, "orders:confirm");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const parsed = orderActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Geçersiz işlem." }, { status: 400 });
  }

  const d = parsed.data;
  const [order] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, d.orderId), eq(purchaseOrders.organizationId, auth.organizationId)))
    .limit(1);

  if (!order) {
    return NextResponse.json({ error: "Sipariş organizasyonunuzda bulunamadı." }, { status: 404 });
  }

  const nextStatus =
    d.action === "onayla"
      ? order.sampleRequired && !order.sampleApproved
        ? "numune_surecinde"
        : "onaylandi"
      : d.action === "revizyon_talep"
        ? "revizyon_talep_edildi"
        : d.action === "kapasite_yetersiz"
          ? "kapasite_yetersiz"
          : order.status;

  await db
    .update(purchaseOrders)
    .set({
      status: nextStatus,
      ...(d.confirmedDeliveryDate ? { confirmedDeliveryDate: d.confirmedDeliveryDate } : {}),
      updatedAt: new Date(),
    })
    .where(eq(purchaseOrders.id, order.id));

  await db.insert(orderStatusHistory).values({
    id: generateId("osh"),
    organizationId: auth.organizationId,
    orderId: order.id,
    action: d.action.toUpperCase(),
    previousStatus: order.status,
    newStatus: nextStatus,
    note: d.note,
    actorName: auth.fullName,
  });

  await db.insert(integrationEvents).values({
    id: generateId("ie"),
    organizationId: auth.organizationId,
    sourceSystem: "MANUFACTURER_PORTAL",
    targetSystem: "EXIMERA_CORE",
    eventType: `PO_${d.action.toUpperCase()}`,
    orderReference: order.poNumber,
    idempotencyKey: `idem-po-act-${order.poNumber}-${Date.now()}`,
    payloadVersion: "1.0",
    status: "basarili",
    payloadSummary: { poNumber: order.poNumber, nextStatus, note: d.note },
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: `ORDER_${d.action.toUpperCase()}`,
    entityType: "purchase_order",
    entityId: order.poNumber,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true, status: nextStatus });
}

// Upload order-level export document (multipart or JSON) with simulated OCR extraction requiring human verification
export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "order_docs:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const ct = req.headers.get("content-type") || "";
  let docId = "";
  let orderId = "";
  let docType = "";
  let documentNo = "";
  let documentDate = new Date().toISOString().slice(0, 10);
  let isMandatory = true;
  let fileId: string | null = null;
  let fileName = "";

  if (ct.includes("multipart/form-data")) {
    const form = await req.formData();
    docId = String(form.get("docId") || "").trim();
    orderId = String(form.get("orderId") || "").trim();
    docType = String(form.get("docType") || "Commercial Invoice").trim();
    documentNo = String(form.get("documentNo") || "").trim();
    documentDate = String(form.get("documentDate") || documentDate).trim();
    isMandatory = form.get("isMandatory") !== "false";
    const file = form.get("file");
    if (file && file instanceof File && file.size > 0) {
      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json({ error: "Dosya en fazla 10 MB olabilir." }, { status: 400 });
      }
      const mime = file.type || "application/octet-stream";
      if (!ALLOWED_MIME_TYPES.has(mime)) {
        return NextResponse.json({ error: `Desteklenmeyen dosya türü: ${mime}` }, { status: 400 });
      }
      const buf = Buffer.from(await file.arrayBuffer());
      const saved = await savePrivateFile({
        organizationId: auth.organizationId,
        folder: "orders",
        originalName: file.name,
        buffer: buf,
      });
      fileId = generateId("file");
      fileName = file.name;
      await db.insert(storedFiles).values({
        id: fileId,
        organizationId: auth.organizationId,
        folder: "orders",
        storagePath: saved.storagePath,
        originalName: file.name,
        mimeType: mime,
        sizeBytes: saved.sizeBytes,
        sha256: saved.sha256,
        uploadedBy: auth.fullName,
        relatedOrderId: orderId || null,
      });
    }
  } else {
    const body = await req.json().catch(() => null);
    if (!body) return NextResponse.json({ error: "Geçersiz gövde." }, { status: 400 });
    docId = String(body.docId || "");
    orderId = String(body.orderId || "");
    docType = String(body.docType || "Commercial Invoice");
    documentNo = String(body.documentNo || "");
    documentDate = String(body.documentDate || documentDate);
    isMandatory = body.isMandatory !== false;
    fileName = String(body.fileName || `${docType.replace(/\s+/g, "-")}.pdf`);
  }

  // Simulated deterministic OCR preview (ALWAYS requires human verification per Section 18.1!)
  const ocrDraft: Record<string, string> = {
    "Belge Türü": docType,
    "Belge No (OCR Taslak)": documentNo || `OCR-${Math.floor(10000 + Math.random() * 89999)}`,
    "Belge Tarihi": documentDate,
    "Düzenleyen": auth.organizationName,
    "Muhatap": "EXIMERA SUPPLY CHAIN A.Ş.",
    "Durum": "İnsan doğrulaması bekleniyor",
  };

  if (docId) {
    const [existing] = await db
      .select()
      .from(orderDocuments)
      .where(and(eq(orderDocuments.id, docId), eq(orderDocuments.organizationId, auth.organizationId)))
      .limit(1);
    if (!existing) return NextResponse.json({ error: "Evrak talebi bulunamadı." }, { status: 404 });

    await db
      .update(orderDocuments)
      .set({
        documentNo: documentNo || existing.documentNo,
        documentDate,
        versionNo: existing.versionNo + 1,
        ...(fileId ? { fileId } : {}),
        fileName: fileName || existing.fileName,
        status: "yuklendi",
        ocrExtractedData: ocrDraft,
        ocrHumanVerified: false, // Mandatory human verification reset on every upload!
        revisionNote: "",
        updatedAt: new Date(),
      })
      .where(eq(orderDocuments.id, existing.id));

    return NextResponse.json({ ok: true, id: existing.id, ocrExtractedData: ocrDraft });
  }

  const [order] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, orderId), eq(purchaseOrders.organizationId, auth.organizationId)))
    .limit(1);
  if (!order) return NextResponse.json({ error: "Sipariş bulunamadı." }, { status: 404 });

  const newId = generateId("od");
  await db.insert(orderDocuments).values({
    id: newId,
    organizationId: auth.organizationId,
    orderId: order.id,
    poNumber: order.poNumber,
    docType,
    isMandatory,
    status: fileName ? "yuklendi" : "bekliyor",
    documentNo,
    documentDate,
    versionNo: 1,
    fileId,
    fileName,
    ocrExtractedData: fileName ? ocrDraft : null,
    ocrHumanVerified: false,
    dueDate: order.confirmedDeliveryDate,
  });

  return NextResponse.json({ ok: true, id: newId }, { status: 201 });
}
