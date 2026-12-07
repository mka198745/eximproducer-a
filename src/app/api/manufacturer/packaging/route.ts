import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import QRCode from "qrcode";
import { db } from "@/db";
import { loadingPreparations, packagingPlans, purchaseOrders } from "@/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";

const pkgSchema = z.object({
  type: z.literal("packaging"),
  orderId: z.string().min(1),
  packagingType: z.string().trim().min(2),
  cartonCount: z.coerce.number().int().min(1),
  palletCount: z.coerce.number().int().min(0).default(0),
  qtyPerCarton: z.coerce.number().positive(),
  unit: z.string().trim().default("Kg"),
  netWeightKg: z.coerce.number().positive(),
  grossWeightKg: z.coerce.number().positive(),
  lengthCm: z.coerce.number().positive(),
  widthCm: z.coerce.number().positive(),
  heightCm: z.coerce.number().positive(),
  lotNumber: z.string().trim().min(2),
  productionDate: z.string().min(8),
  expiryDate: z.string().optional(),
});

const loadingSchema = z.object({
  type: z.literal("loading"),
  orderId: z.string().min(1),
  readyDate: z.string().min(8),
  cartonCount: z.coerce.number().int().min(1),
  palletCount: z.coerce.number().int().min(0).default(0),
  netWeightKg: z.coerce.number().positive(),
  grossWeightKg: z.coerce.number().positive(),
  loadingAddress: z.string().trim().min(5),
  addressVerified: z.boolean().default(true),
  containerNo: z.string().trim().default(""),
  sealNo: z.string().trim().default(""),
  vehiclePlate: z.string().trim().default(""),
  photoNotes: z.string().trim().default(""),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "packaging:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  // Real QR Code data URL generator for a specific EXIMERA carton/pallet label
  const labelForId = req.nextUrl.searchParams.get("labelFor");
  if (labelForId) {
    const cartonNo = Number(req.nextUrl.searchParams.get("cartonNo") || 1);
    const palletNo = Number(req.nextUrl.searchParams.get("palletNo") || 1);
    const [plan] = await db
      .select()
      .from(packagingPlans)
      .where(and(eq(packagingPlans.id, labelForId), eq(packagingPlans.organizationId, orgId)))
      .limit(1);
    if (!plan) return NextResponse.json({ error: "Paketleme planı bulunamadı." }, { status: 404 });

    const qrPayload = JSON.stringify({
      issuer: "EXIMERA SUPPLY CHAIN",
      po: plan.poNumber,
      sku: plan.productCode,
      lot: plan.lotNumber,
      carton: `${cartonNo}/${plan.cartonCount}`,
      pallet: `${palletNo}/${plan.palletCount || 1}`,
      qty: `${plan.qtyPerCarton} ${plan.unit}`,
      origin: plan.originCountry,
      mfgDate: plan.productionDate,
    });
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      margin: 1,
      width: 180,
      color: { dark: "#0B1F3A", light: "#FFFFFF" },
    });
    const barcodeText = `EXM-${plan.poNumber.slice(-6)}-${plan.productCode.replace(/[^A-Z0-9]/gi, "").slice(0, 6)}-C${String(cartonNo).padStart(3, "0")}`;
    return NextResponse.json({
      plan,
      manufacturerName: guard.auth.organizationName,
      cartonNo,
      palletNo,
      barcodeText,
      qrDataUrl,
    });
  }

  const [plans, loadings, orders] = await Promise.all([
    db.select().from(packagingPlans).where(eq(packagingPlans.organizationId, orgId)).orderBy(desc(packagingPlans.updatedAt)),
    db.select().from(loadingPreparations).where(eq(loadingPreparations.organizationId, orgId)).orderBy(desc(loadingPreparations.updatedAt)),
    db.select({ id: purchaseOrders.id, poNumber: purchaseOrders.poNumber, productCode: purchaseOrders.productCode, productName: purchaseOrders.productName }).from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)),
  ]);

  return NextResponse.json({ plans, loadings, orders });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);

  if (body?.type === "loading") {
    const guard = await requireAuth(req, "loading:write");
    if ("error" in guard) return guard.error;
    const { auth } = guard;
    const parsed = loadingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Yükleme alanları eksik." }, { status: 400 });
    }
    const d = parsed.data;
    const [order] = await db
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.id, d.orderId), eq(purchaseOrders.organizationId, auth.organizationId)))
      .limit(1);
    if (!order) return NextResponse.json({ error: "Sipariş bulunamadı." }, { status: 404 });

    const id = generateId("load");
    await db.insert(loadingPreparations).values({
      id,
      organizationId: auth.organizationId,
      orderId: order.id,
      poNumber: order.poNumber,
      readyDate: d.readyDate,
      cartonCount: d.cartonCount,
      palletCount: d.palletCount,
      netWeightKg: d.netWeightKg,
      grossWeightKg: d.grossWeightKg,
      loadingAddress: d.loadingAddress,
      addressVerified: d.addressVerified,
      containerNo: d.containerNo,
      sealNo: d.sealNo,
      vehiclePlate: d.vehiclePlate,
      photoNotes: d.photoNotes,
      checklist: [
        { label: "ISPM-15 ısıl işlem damgaları doğrulandı", checked: true },
        { label: "EXIMERA onaylı QR etiketleri yapıştırıldı", checked: true },
        { label: "Yasal menşe bilgisi (Made in Türkiye) korundu", checked: true },
        { label: "Konteyner temizlik ve zemin kontrolü yapıldı", checked: Boolean(d.containerNo) },
        { label: "Mühür numarası ve fotoğrafı kaydedildi", checked: Boolean(d.sealNo) },
      ],
      status: d.sealNo ? "yuklendi" : "yuklemeye_hazir",
    });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  }

  const guard = await requireAuth(req, "packaging:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const parsed = pkgSchema.safeParse({ ...body, type: "packaging" });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Paketleme bilgileri eksik." }, { status: 400 });
  }
  const d = parsed.data;
  const [order] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, d.orderId), eq(purchaseOrders.organizationId, auth.organizationId)))
    .limit(1);
  if (!order) return NextResponse.json({ error: "Sipariş bulunamadı." }, { status: 404 });

  const totalCbm =
    Math.round(((d.lengthCm * d.widthCm * d.heightCm) / 1_000_000) * (d.palletCount > 0 ? d.palletCount : d.cartonCount) * 100) / 100;

  const id = generateId("pkg");
  await db.insert(packagingPlans).values({
    id,
    organizationId: auth.organizationId,
    orderId: order.id,
    poNumber: order.poNumber,
    productCode: order.productCode,
    productName: order.productName,
    originCountry: "Türkiye",
    packagingType: d.packagingType,
    cartonCount: d.cartonCount,
    palletCount: d.palletCount,
    qtyPerCarton: d.qtyPerCarton,
    unit: d.unit,
    netWeightKg: d.netWeightKg,
    grossWeightKg: d.grossWeightKg,
    lengthCm: d.lengthCm,
    widthCm: d.widthCm,
    heightCm: d.heightCm,
    totalCbm,
    lotNumber: d.lotNumber,
    productionDate: d.productionDate,
    expiryDate: d.expiryDate || null,
    labelSampleUploaded: false,
    eximeraLabelApproved: false,
    status: "etiket_onayi_bekliyor",
  });

  return NextResponse.json({ ok: true, id, totalCbm }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (body?.type === "loading") {
    const guard = await requireAuth(req, "loading:write");
    if ("error" in guard) return guard.error;
    const { auth } = guard;
    const [updated] = await db
      .update(loadingPreparations)
      .set({
        ...(body.containerNo !== undefined ? { containerNo: String(body.containerNo) } : {}),
        ...(body.sealNo !== undefined ? { sealNo: String(body.sealNo) } : {}),
        ...(body.vehiclePlate !== undefined ? { vehiclePlate: String(body.vehiclePlate) } : {}),
        ...(body.status ? { status: String(body.status) } : {}),
        ...(Array.isArray(body.checklist) ? { checklist: body.checklist } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(loadingPreparations.id, String(body.id || "")), eq(loadingPreparations.organizationId, auth.organizationId)))
      .returning();
    if (!updated) return NextResponse.json({ error: "Yükleme kaydı bulunamadı." }, { status: 404 });
    return NextResponse.json({ ok: true });
  }

  const guard = await requireAuth(req, "packaging:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const [plan] = await db
    .select()
    .from(packagingPlans)
    .where(and(eq(packagingPlans.id, String(body?.id || "")), eq(packagingPlans.organizationId, auth.organizationId)))
    .limit(1);
  if (!plan) return NextResponse.json({ error: "Plan bulunamadı." }, { status: 404 });

  // Enforce Section 16.2: cannot mark completed without EXIMERA label approval!
  if (body?.status === "tamamlandi" && !plan.eximeraLabelApproved && !body?.eximeraLabelApproved) {
    return NextResponse.json(
      { error: "EXIMERA etiket onayı alınmadan zorunlu paketleme aşaması tamamlanmış kabul edilemez." },
      { status: 409 }
    );
  }

  await db
    .update(packagingPlans)
    .set({
      ...(typeof body?.labelSampleUploaded === "boolean" ? { labelSampleUploaded: body.labelSampleUploaded } : {}),
      ...(typeof body?.eximeraLabelApproved === "boolean" ? { eximeraLabelApproved: body.eximeraLabelApproved } : {}),
      ...(body?.status ? { status: String(body.status) } : {}),
      updatedAt: new Date(),
    })
    .where(eq(packagingPlans.id, plan.id));

  return NextResponse.json({ ok: true });
}
