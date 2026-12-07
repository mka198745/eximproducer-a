import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  factoryProductionLines,
  manufacturerFactories,
  productionCapacityHistory,
  purchaseOrders,
} from "@/db/schema";
import { generateId } from "@/lib/security/crypto";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";

// ---------------------------------------------------------------------------
// /api/manufacturer/capacity — Bölüm 10 (Kapasite planlama) & Bölüm 29 (API)
// Fabrika/hat kapasitesi, doluluk, sipariş yükü, geçmiş ve güncelleme.
// ---------------------------------------------------------------------------

const updateSchema = z.object({
  action: z.literal("update_capacity"),
  factoryId: z.string().min(1, "Fabrika seçimi zorunludur."),
  lineId: z.string().optional(),
  monthlyCapacity: z.number().min(0).max(1_000_000),
  allocatedCapacity: z.number().min(0).max(1_000_000).optional(),
  annualCapacity: z.number().min(0).max(100_000_000).optional(),
  reason: z.string().trim().min(3, "Değişiklik gerekçesi zorunludur.").max(300),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "capacity:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [factories, lines, orders, history] = await Promise.all([
    db.select().from(manufacturerFactories).where(eq(manufacturerFactories.organizationId, orgId)),
    db.select().from(factoryProductionLines).where(eq(factoryProductionLines.organizationId, orgId)),
    db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)),
    db
      .select()
      .from(productionCapacityHistory)
      .where(eq(productionCapacityHistory.organizationId, orgId))
      .orderBy(desc(productionCapacityHistory.createdAt))
      .limit(30),
  ]);

  const activeOrders = orders.filter((o) => !["tamamlandi", "iptal"].includes(o.status));

  const factoryView = factories.map((f) => {
    const fLines = lines.filter((l) => l.factoryId === f.id);
    const lineMonthly = fLines.reduce((s, l) => s + l.monthlyCapacity, 0);
    const lineAllocated = fLines.reduce((s, l) => s + l.allocatedCapacity, 0);
    const monthlyCapacity = lineMonthly > 0 ? lineMonthly : f.monthlyCapacity;
    const allocated = lineAllocated > 0 ? lineAllocated : (monthlyCapacity * f.currentUtilizationPct) / 100;
    const openOrders = activeOrders.filter((o) => o.factoryId === f.id);
    return {
      id: f.id,
      code: f.code,
      name: f.name,
      city: f.city,
      country: f.country,
      capacityUnit: f.capacityUnit,
      monthlyCapacity,
      annualCapacity: f.annualCapacity,
      allocatedCapacity: Math.round(allocated * 100) / 100,
      availableCapacity: Math.round(Math.max(0, monthlyCapacity - allocated) * 100) / 100,
      utilizationPct: monthlyCapacity > 0 ? Math.round((allocated / monthlyCapacity) * 1000) / 10 : 0,
      shiftPattern: f.shiftPattern,
      workingDaysPerWeek: f.workingDaysPerWeek,
      maintenanceStatus: f.maintenanceStatus,
      nextMaintenanceDate: f.nextMaintenanceDate,
      activeOrderCount: openOrders.length,
      activeOrderQuantity: openOrders.reduce((s, o) => s + o.quantity, 0),
      lines: fLines.map((l) => ({
        id: l.id,
        lineCode: l.lineCode,
        name: l.name,
        productGroup: l.productGroup,
        monthlyCapacity: l.monthlyCapacity,
        allocatedCapacity: l.allocatedCapacity,
        availableCapacity: Math.round(Math.max(0, l.monthlyCapacity - l.allocatedCapacity) * 100) / 100,
        utilizationPct:
          l.monthlyCapacity > 0 ? Math.round((l.allocatedCapacity / l.monthlyCapacity) * 1000) / 10 : 0,
        unit: l.unit,
        shifts: l.shifts,
        status: l.status,
      })),
    };
  });

  const totalMonthly = factoryView.reduce((s, f) => s + f.monthlyCapacity, 0);
  const totalAllocated = factoryView.reduce((s, f) => s + f.allocatedCapacity, 0);

  // Sipariş yükü: üretim bitiş ayına göre gruplanır (aktif siparişler).
  const loadMap = new Map<string, { month: string; orders: number; quantity: number }>();
  for (const o of activeOrders) {
    const raw = o.productionEndDate ?? o.confirmedDeliveryDate ?? "";
    const month = /^\d{4}-\d{2}/.test(raw) ? raw.slice(0, 7) : "tarih_yok";
    const bucket = loadMap.get(month) ?? { month, orders: 0, quantity: 0 };
    bucket.orders += 1;
    bucket.quantity += o.quantity;
    loadMap.set(month, bucket);
  }

  return NextResponse.json(
    {
      capacityUnit: factories[0]?.capacityUnit ?? "Ton",
      totals: {
        monthlyCapacity: totalMonthly,
        allocatedCapacity: Math.round(totalAllocated * 100) / 100,
        availableCapacity: Math.round(Math.max(0, totalMonthly - totalAllocated) * 100) / 100,
        utilizationPct: totalMonthly > 0 ? Math.round((totalAllocated / totalMonthly) * 1000) / 10 : 0,
        factoryCount: factoryView.length,
        lineCount: lines.length,
      },
      factories: factoryView,
      orderLoad: Array.from(loadMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
      alerts: factoryView
        .filter((f) => f.utilizationPct >= 85)
        .map((f) => ({
          factoryId: f.id,
          factoryName: f.name,
          utilizationPct: f.utilizationPct,
          level: f.utilizationPct >= 100 ? "kritik" : "uyari",
          messageTr:
            f.utilizationPct >= 100
              ? `${f.name} kapasitesi %${f.utilizationPct} dolulukla aşıldı.`
              : `${f.name} kapasitesi %${f.utilizationPct} doluluğa ulaştı.`,
        })),
      history: history.map((h) => ({
        id: h.id,
        factoryId: h.factoryId,
        lineId: h.lineId,
        previousMonthlyCapacity: h.previousMonthlyCapacity,
        newMonthlyCapacity: h.newMonthlyCapacity,
        previousAllocated: h.previousAllocated,
        newAllocated: h.newAllocated,
        reason: h.reason,
        changedBy: h.changedBy,
        createdAt: h.createdAt,
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "capacity:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const ip = getClientIp(req);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Doğrulama hatası." },
      { status: 422 }
    );
  }

  const data = parsed.data;

  const [factory] = await db
    .select()
    .from(manufacturerFactories)
    .where(eq(manufacturerFactories.id, data.factoryId))
    .limit(1);

  // Tenant isolation: factory must belong to the session organization.
  if (!factory || factory.organizationId !== auth.organizationId) {
    return NextResponse.json({ error: "Fabrika bulunamadı." }, { status: 404 });
  }

  let line = null as typeof factoryProductionLines.$inferSelect | null;
  if (data.lineId) {
    const [found] = await db
      .select()
      .from(factoryProductionLines)
      .where(eq(factoryProductionLines.id, data.lineId))
      .limit(1);
    if (!found || found.organizationId !== auth.organizationId || found.factoryId !== factory.id) {
      return NextResponse.json({ error: "Üretim hattı bulunamadı." }, { status: 404 });
    }
    line = found;
  }

  const previousMonthly = line ? line.monthlyCapacity : factory.monthlyCapacity;
  const previousAllocated = line ? line.allocatedCapacity : Math.round((factory.monthlyCapacity * factory.currentUtilizationPct) / 100);
  const newAllocated = data.allocatedCapacity ?? previousAllocated;

  if (data.allocatedCapacity !== undefined && data.allocatedCapacity > data.monthlyCapacity) {
    return NextResponse.json(
      { error: "Dolu kapasite, toplam aylık kapasiteyi aşamaz.", code: "CAPACITY_EXCEEDS_LIMIT" },
      { status: 422 }
    );
  }

  if (line) {
    await db
      .update(factoryProductionLines)
      .set({
        monthlyCapacity: data.monthlyCapacity,
        allocatedCapacity: newAllocated,
        updatedAt: new Date(),
      })
      .where(eq(factoryProductionLines.id, line.id));
  }

  // Factory totals: hat varsa hatlardan, yoksa doğrudan.
  const linesAfter = await db
    .select()
    .from(factoryProductionLines)
    .where(eq(factoryProductionLines.organizationId, auth.organizationId));
  const factoryLines = linesAfter.filter((l) => l.factoryId === factory.id);
  const summedMonthly = factoryLines.reduce((s, l) => s + l.monthlyCapacity, 0);
  const summedAllocated = factoryLines.reduce((s, l) => s + l.allocatedCapacity, 0);

  const monthlyCapacity = summedMonthly > 0 ? summedMonthly : data.monthlyCapacity;
  const allocated = summedMonthly > 0 ? summedAllocated : newAllocated;

  await db
    .update(manufacturerFactories)
    .set({
      monthlyCapacity,
      annualCapacity: data.annualCapacity ?? (data.monthlyCapacity ? Math.round(data.monthlyCapacity * 12 * 100) / 100 : factory.annualCapacity),
      currentUtilizationPct: monthlyCapacity > 0 ? Math.round((allocated / monthlyCapacity) * 1000) / 10 : 0,
    })
    .where(eq(manufacturerFactories.id, factory.id));

  await db.insert(productionCapacityHistory).values({
    id: generateId("chist"),
    organizationId: auth.organizationId,
    factoryId: factory.id,
    lineId: line?.id ?? null,
    previousMonthlyCapacity: previousMonthly,
    newMonthlyCapacity: data.monthlyCapacity,
    previousAllocated,
    newAllocated,
    reason: data.reason,
    changedBy: auth.fullName,
  });

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "CAPACITY_UPDATED",
    entityType: line ? "production_line" : "factory",
    entityId: line?.id ?? factory.id,
    ipAddress: ip,
    details: {
      factoryId: factory.id,
      monthlyCapacity: data.monthlyCapacity,
      previousMonthlyCapacity: previousMonthly,
      reason: data.reason,
    },
  });

  return NextResponse.json({
    ok: true,
    factoryId: factory.id,
    lineId: line?.id ?? null,
    monthlyCapacity,
    allocatedCapacity: allocated,
    utilizationPct: monthlyCapacity > 0 ? Math.round((allocated / monthlyCapacity) * 1000) / 10 : 0,
  });
}
