import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { productCategories, products, productVersions } from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";

const createProductSchema = z.object({
  code: z.string().trim().min(2, "Ürün kodu zorunludur."),
  name: z.string().trim().min(3, "Ürün adı zorunludur."),
  categoryCode: z.string().trim().min(2),
  categoryNameTr: z.string().trim().min(2),
  subCategory: z.string().trim().optional().default(""),
  description: z.string().trim().optional().default(""),
  specifications: z.record(z.string(), z.string()).optional().default({}),
  hsCode: z.string().trim().min(4, "HS Code zorunludur."),
  gtipCode: z.string().trim().optional().default(""),
  originCountry: z.string().trim().default("Türkiye"),
  brand: z.string().trim().optional().default(""),
  model: z.string().trim().optional().default(""),
  productionStandard: z.string().trim().optional().default(""),
  qualityStandard: z.string().trim().optional().default(""),
  packagingType: z.string().trim().default("İhracat Paleti"),
  unit: z.string().trim().default("Ton"),
  moq: z.coerce.number().min(0.1),
  monthlyCapacity: z.coerce.number().min(0).default(0),
  leadTimeDays: z.coerce.number().int().min(1).default(21),
  sampleLeadTimeDays: z.coerce.number().int().min(1).default(7),
  hasTds: z.boolean().optional().default(false),
  hasCoa: z.boolean().optional().default(false),
  hasSds: z.boolean().optional().default(false),
  requiredCertificates: z.array(z.string()).optional().default([]),
});

const updateProductSchema = createProductSchema.partial().extend({
  id: z.string().min(1),
  changeSummary: z.string().trim().min(3, "Versiyon değişiklik açıklaması zorunludur."),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "products:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [items, versions, categories] = await Promise.all([
    db.select().from(products).where(eq(products.organizationId, orgId)).orderBy(desc(products.updatedAt)),
    db.select().from(productVersions).where(eq(productVersions.organizationId, orgId)).orderBy(desc(productVersions.versionNo)),
    db.select().from(productCategories).where(eq(productCategories.isActive, true)),
  ]);

  const vMap = new Map<string, typeof versions>();
  for (const v of versions) {
    const arr = vMap.get(v.productId) ?? [];
    arr.push(v);
    vMap.set(v.productId, arr);
  }

  return NextResponse.json({
    products: items.map((p) => ({ ...p, versions: vMap.get(p.id) ?? [] })),
    categories,
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "products:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = createProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Ürün bilgisi hatalı." }, { status: 400 });
  }

  const d = parsed.data;
  const id = generateId("prod");
  const img = d.categoryCode === "galvanizli_tel" ? "/images/product-steel-wire.png" : "/images/product-steel-rebar.png";

  await db.insert(products).values({
    id,
    organizationId: auth.organizationId,
    code: d.code,
    name: d.name,
    categoryCode: d.categoryCode,
    categoryNameTr: d.categoryNameTr,
    subCategory: d.subCategory,
    description: d.description,
    specifications: d.specifications,
    hsCode: d.hsCode,
    gtipCode: d.gtipCode,
    originCountry: d.originCountry,
    brand: d.brand || auth.organizationBrand,
    model: d.model,
    productionStandard: d.productionStandard,
    qualityStandard: d.qualityStandard,
    packagingType: d.packagingType,
    unit: d.unit,
    moq: d.moq,
    monthlyCapacity: d.monthlyCapacity,
    annualCapacity: d.monthlyCapacity * 12,
    leadTimeDays: d.leadTimeDays,
    sampleLeadTimeDays: d.sampleLeadTimeDays,
    imageUrl: img,
    hasTds: d.hasTds,
    hasCoa: d.hasCoa,
    hasSds: d.hasSds,
    requiredCertificates: d.requiredCertificates,
    status: "aktif",
    currentVersion: 1,
  });

  await db.insert(productVersions).values({
    id: generateId("pv"),
    organizationId: auth.organizationId,
    productId: id,
    versionNo: 1,
    snapshot: { name: d.name, hsCode: d.hsCode, specifications: d.specifications, moq: d.moq, productionStandard: d.productionStandard },
    changeSummary: "İlk katalog versiyonu oluşturuldu",
    createdBy: auth.fullName,
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "PRODUCT_CREATED",
    entityType: "product",
    entityId: id,
    ipAddress: getClientIp(req),
    details: { code: d.code, name: d.name },
  });

  return NextResponse.json({ ok: true, id }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "products:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = updateProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Geçersiz güncelleme." }, { status: 400 });
  }

  const { id, changeSummary, ...rest } = parsed.data;
  const [existing] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, id), eq(products.organizationId, auth.organizationId)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Ürün organizasyonunuzda bulunamadı." }, { status: 404 });
  }

  const nextVer = existing.currentVersion + 1;
  const [updated] = await db
    .update(products)
    .set({
      ...rest,
      ...(rest.monthlyCapacity !== undefined ? { annualCapacity: rest.monthlyCapacity * 12 } : {}),
      currentVersion: nextVer,
      updatedAt: new Date(),
    })
    .where(eq(products.id, existing.id))
    .returning();

  // Preserve immutable version snapshot — active purchase orders keep their lockedTechnicalSpec!
  await db.insert(productVersions).values({
    id: generateId("pv"),
    organizationId: auth.organizationId,
    productId: existing.id,
    versionNo: nextVer,
    snapshot: {
      name: updated.name,
      hsCode: updated.hsCode,
      specifications: updated.specifications,
      moq: updated.moq,
      productionStandard: updated.productionStandard,
    },
    changeSummary,
    createdBy: auth.fullName,
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "PRODUCT_VERSIONED",
    entityType: "product",
    entityId: existing.id,
    ipAddress: getClientIp(req),
    details: { versionNo: nextVer, changeSummary },
  });

  return NextResponse.json({ ok: true, versionNo: nextVer });
}
