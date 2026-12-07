import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  factoryProductionLines,
  manufacturerFactories,
  productionCapacityHistory,
} from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { generateId } from "@/lib/security/crypto";

const factorySchema = z.object({
  type: z.literal("factory"),
  code: z.string().trim().min(2),
  name: z.string().trim().min(3),
  country: z.string().trim().default("Türkiye"),
  city: z.string().trim().min(2),
  address: z.string().trim().min(5),
  productionAreaSqm: z.coerce.number().int().min(0).default(0),
  warehouseAreaSqm: z.coerce.number().int().min(0).default(0),
  productGroups: z.array(z.string()).default([]),
  machinerySummary: z.string().trim().default(""),
  monthlyCapacity: z.coerce.number().min(0),
  capacityUnit: z.string().trim().default("Ton"),
  shiftPattern: z.string().trim().default("2 Vardiya (16 Saat/Gün)"),
  workingDaysPerWeek: z.coerce.number().int().min(1).max(7).default(6),
});

const lineSchema = z.object({
  type: z.literal("line"),
  factoryId: z.string().min(1),
  lineCode: z.string().trim().min(2),
  name: z.string().trim().min(2),
  productGroup: z.string().trim().min(2),
  machineryList: z.string().trim().default(""),
  monthlyCapacity: z.coerce.number().min(1),
  allocatedCapacity: z.coerce.number().min(0).default(0),
  unit: z.string().trim().default("Ton"),
  shifts: z.coerce.number().int().min(1).max(4).default(2),
});

const updateCapacitySchema = z.object({
  lineId: z.string().min(1),
  monthlyCapacity: z.coerce.number().min(1),
  allocatedCapacity: z.coerce.number().min(0),
  status: z.enum(["calisiyor", "bakimda", "bosta"]).optional(),
  shifts: z.coerce.number().int().min(1).max(4).optional(),
  reason: z.string().trim().min(3, "Değişiklik nedeni zorunludur (tarihçe için)."),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "factories:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [factories, lines, history] = await Promise.all([
    db.select().from(manufacturerFactories).where(eq(manufacturerFactories.organizationId, orgId)).orderBy(manufacturerFactories.code),
    db.select().from(factoryProductionLines).where(eq(factoryProductionLines.organizationId, orgId)).orderBy(factoryProductionLines.lineCode),
    db.select().from(productionCapacityHistory).where(eq(productionCapacityHistory.organizationId, orgId)).orderBy(desc(productionCapacityHistory.createdAt)).limit(20),
  ]);

  const totalMonthly = lines.reduce((s, l) => s + l.monthlyCapacity, 0);
  const totalAllocated = lines.reduce((s, l) => s + l.allocatedCapacity, 0);

  return NextResponse.json({
    factories,
    lines,
    history,
    summary: {
      factoryCount: factories.length,
      lineCount: lines.length,
      totalMonthlyCapacity: totalMonthly,
      totalAllocatedCapacity: totalAllocated,
      availableCapacity: Math.max(0, totalMonthly - totalAllocated),
      utilizationPct: totalMonthly > 0 ? Math.round((totalAllocated / totalMonthly) * 1000) / 10 : 0,
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "factories:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  if (body?.type === "line") {
    const parsed = lineSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Hat bilgileri eksik." }, { status: 400 });
    }
    // Verify factory belongs to caller org!
    const [fac] = await db
      .select({ id: manufacturerFactories.id })
      .from(manufacturerFactories)
      .where(and(eq(manufacturerFactories.id, parsed.data.factoryId), eq(manufacturerFactories.organizationId, auth.organizationId)))
      .limit(1);
    if (!fac) {
      return NextResponse.json({ error: "Fabrika organizasyonunuzda bulunamadı." }, { status: 404 });
    }

    const id = generateId("line");
    await db.insert(factoryProductionLines).values({
      id,
      organizationId: auth.organizationId,
      factoryId: parsed.data.factoryId,
      lineCode: parsed.data.lineCode,
      name: parsed.data.name,
      productGroup: parsed.data.productGroup,
      machineryList: parsed.data.machineryList,
      monthlyCapacity: parsed.data.monthlyCapacity,
      allocatedCapacity: parsed.data.allocatedCapacity,
      unit: parsed.data.unit,
      shifts: parsed.data.shifts,
      status: "calisiyor",
    });

    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "PRODUCTION_LINE_CREATED",
      entityType: "factory_production_line",
      entityId: id,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  }

  const parsed = factorySchema.safeParse({ ...body, type: "factory" });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Tesis bilgileri eksik." }, { status: 400 });
  }

  const id = generateId("fac");
  await db.insert(manufacturerFactories).values({
    id,
    organizationId: auth.organizationId,
    code: parsed.data.code,
    name: parsed.data.name,
    country: parsed.data.country,
    city: parsed.data.city,
    address: parsed.data.address,
    productionAreaSqm: parsed.data.productionAreaSqm,
    warehouseAreaSqm: parsed.data.warehouseAreaSqm,
    productGroups: parsed.data.productGroups,
    machinerySummary: parsed.data.machinerySummary,
    monthlyCapacity: parsed.data.monthlyCapacity,
    annualCapacity: parsed.data.monthlyCapacity * 12,
    capacityUnit: parsed.data.capacityUnit,
    shiftPattern: parsed.data.shiftPattern,
    workingDaysPerWeek: parsed.data.workingDaysPerWeek,
    imageUrl: "/images/factory-kocaeli.png",
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "FACTORY_CREATED",
    entityType: "manufacturer_factory",
    entityId: id,
    ipAddress: getClientIp(req),
  });
  return NextResponse.json({ ok: true, id }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "capacity:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = updateCapacitySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Geçersiz kapasite verisi." }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(factoryProductionLines)
    .where(and(eq(factoryProductionLines.id, parsed.data.lineId), eq(factoryProductionLines.organizationId, auth.organizationId)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Üretim hattı bulunamadı." }, { status: 404 });
  }

  await db
    .update(factoryProductionLines)
    .set({
      monthlyCapacity: parsed.data.monthlyCapacity,
      allocatedCapacity: parsed.data.allocatedCapacity,
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
      ...(parsed.data.shifts ? { shifts: parsed.data.shifts } : {}),
      updatedAt: new Date(),
    })
    .where(eq(factoryProductionLines.id, existing.id));

  await db.insert(productionCapacityHistory).values({
    id: generateId("caph"),
    organizationId: auth.organizationId,
    factoryId: existing.factoryId,
    lineId: existing.id,
    previousMonthlyCapacity: existing.monthlyCapacity,
    newMonthlyCapacity: parsed.data.monthlyCapacity,
    previousAllocated: existing.allocatedCapacity,
    newAllocated: parsed.data.allocatedCapacity,
    reason: parsed.data.reason,
    changedBy: auth.fullName,
  });

  // Recalculate parent factory totals
  const siblingLines = await db
    .select()
    .from(factoryProductionLines)
    .where(and(eq(factoryProductionLines.factoryId, existing.factoryId), eq(factoryProductionLines.organizationId, auth.organizationId)));
  const sumCap = siblingLines.reduce((s, l) => s + l.monthlyCapacity, 0);
  const sumAlloc = siblingLines.reduce((s, l) => s + l.allocatedCapacity, 0);
  const util = sumCap > 0 ? Math.round((sumAlloc / sumCap) * 100) : 0;

  await db
    .update(manufacturerFactories)
    .set({
      monthlyCapacity: sumCap,
      annualCapacity: sumCap * 12,
      currentUtilizationPct: util,
      updatedAt: new Date(),
    })
    .where(eq(manufacturerFactories.id, existing.factoryId));

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "CAPACITY_UPDATED",
    entityType: "factory_production_line",
    entityId: existing.id,
    ipAddress: getClientIp(req),
    details: { prevCap: existing.monthlyCapacity, newCap: parsed.data.monthlyCapacity, reason: parsed.data.reason },
  });

  return NextResponse.json({ ok: true });
}
