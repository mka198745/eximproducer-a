import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  manufacturerContacts,
  manufacturerProfiles,
  manufacturerStatusHistory,
  onboardingApplications,
  onboardingSteps,
  organizations,
  performanceCriteria,
  performanceScores,
} from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { hasPermission } from "@/lib/security/rbac";

const updateProfileSchema = z.object({
  legalName: z.string().trim().min(2).optional(),
  tradeBrand: z.string().trim().min(2).optional(),
  companyType: z.string().trim().optional(),
  country: z.string().trim().optional(),
  city: z.string().trim().optional(),
  address: z.string().trim().optional(),
  website: z.string().trim().optional(),
  foundedYear: z.coerce.number().int().min(1900).max(2026).nullable().optional(),
  tradeRegistryNo: z.string().trim().optional(),
  taxNumber: z.string().trim().optional(),
  taxOffice: z.string().trim().optional(),
  mainSector: z.string().trim().optional(),
  subSectors: z.array(z.string()).optional(),
  exportCountries: z.array(z.string()).optional(),
  exportExperienceYears: z.coerce.number().int().min(0).optional(),
  employeeCount: z.coerce.number().int().min(0).optional(),
  capacitySummary: z.string().trim().optional(),
  annualRevenueBand: z.string().trim().optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().optional(),
  presentationSummary: z.string().trim().optional(),
});

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "profile:read");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const orgId = auth.organizationId;

  const [profileRows, contacts, statusHist, onboarding, steps, criteria, scores] =
    await Promise.all([
      db.select().from(manufacturerProfiles).where(eq(manufacturerProfiles.organizationId, orgId)).limit(1),
      db.select().from(manufacturerContacts).where(eq(manufacturerContacts.organizationId, orgId)),
      db.select().from(manufacturerStatusHistory).where(eq(manufacturerStatusHistory.organizationId, orgId)).orderBy(desc(manufacturerStatusHistory.createdAt)),
      db.select().from(onboardingApplications).where(eq(onboardingApplications.organizationId, orgId)).limit(1),
      db.select().from(onboardingSteps).where(eq(onboardingSteps.organizationId, orgId)).orderBy(onboardingSteps.stepOrder),
      db.select().from(performanceCriteria).orderBy(performanceCriteria.orderNo),
      db.select().from(performanceScores).where(eq(performanceScores.organizationId, orgId)),
    ]);

  const rawProfile = profileRows[0] ?? null;
  const canViewRevenue = hasPermission(auth.permissions, "profile:revenue");
  const profile = rawProfile
    ? {
        ...rawProfile,
        annualRevenueBand: canViewRevenue
          ? rawProfile.annualRevenueBand
          : "Kısıtlı alan (Yalnızca Firma Sahibi / Finans)",
      }
    : null;

  const scoreMap = new Map(scores.map((s) => [s.criterionCode, s]));
  const scorecard = criteria.map((c) => {
    const s = scoreMap.get(c.code);
    return {
      ...c,
      score: s?.score ?? null,
      sampleSize: s?.sampleSize ?? 0,
      note: s?.note ?? "Henüz yeterli ölçüm verisi yok (varsayımsal puan üretilmez).",
      period: s?.period ?? "2025-Q2",
    };
  });

  return NextResponse.json({
    organization: {
      id: auth.organizationId,
      code: auth.organizationCode,
      status: auth.organizationStatus,
    },
    profile,
    contacts,
    statusHistory: statusHist,
    onboarding: onboarding[0] ?? null,
    onboardingSteps: steps,
    scorecard,
    canViewRevenue,
  });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "profile:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Geçersiz veri." },
      { status: 400 }
    );
  }

  const updateData = { ...parsed.data, updatedAt: new Date() };
  if (!hasPermission(auth.permissions, "profile:revenue")) {
    delete updateData.annualRevenueBand;
  }

  await db
    .update(manufacturerProfiles)
    .set(updateData)
    .where(eq(manufacturerProfiles.organizationId, auth.organizationId));

  if (parsed.data.legalName || parsed.data.tradeBrand || parsed.data.city || parsed.data.country) {
    await db
      .update(organizations)
      .set({
        ...(parsed.data.legalName ? { legalName: parsed.data.legalName } : {}),
        ...(parsed.data.tradeBrand ? { tradeBrand: parsed.data.tradeBrand } : {}),
        ...(parsed.data.city ? { city: parsed.data.city } : {}),
        ...(parsed.data.country ? { country: parsed.data.country } : {}),
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, auth.organizationId));
  }

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "PROFILE_UPDATED",
    entityType: "manufacturer_profile",
    entityId: auth.organizationId,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
