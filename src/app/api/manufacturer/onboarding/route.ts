import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  factoryAuditResponses,
  factoryAudits,
  manufacturerContacts,
  manufacturerDocuments,
  manufacturerFactories,
  manufacturerProfiles,
  manufacturerStatusHistory,
  onboardingApplications,
  onboardingSteps,
  organizations,
  products,
} from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { daysUntil } from "@/lib/manufacturer-db/adapter";
import { generateId } from "@/lib/security/crypto";

// ---------------------------------------------------------------------------
// Üretici onboarding (Bölüm 6) — 10 adımlı doğrulama
//
// Adımların çoğu **veriden otomatik doğrulanır** (profil alanları, yetkili kişi,
// yasal belge, fabrika, ürün, sertifika, kapasite, 25 kriter ön beyanı).
// Kullanıcı yalnızca not ekleyebilir ve eksiksiz başvuruyu incelemeye gönderebilir.
// Nihai onay (10. adım) yalnızca EXIMERA tarafında verilir; bu portalda endpoint yoktur.
// ---------------------------------------------------------------------------

const STEP_ORDER = [
  "account",
  "company",
  "contacts",
  "legal_docs",
  "factories",
  "products",
  "certificates",
  "capacity",
  "audit_self",
  "approval",
] as const;

const STEP_TITLES: Record<string, string> = {
  account: "Hesap oluşturma",
  company: "Firma bilgileri",
  contacts: "Yetkili kişi bilgileri",
  legal_docs: "Yasal belgeler",
  factories: "Üretim tesisi bilgileri",
  products: "Ürün ve kategori bilgileri",
  certificates: "Sertifikalar",
  capacity: "Kapasite bilgileri",
  audit_self: "Fabrika denetim ön beyanı",
  approval: "EXIMERA nihai onayı",
};

const patchSchema = z.object({
  stepCode: z.string().min(1),
  note: z.string().trim().max(500).default(""),
});

const postSchema = z.object({
  action: z.enum(["submit", "withdraw", "recheck"]),
});

type Blocker = { stepCode: string; titleTr: string; detail: string };

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "profile:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const data = await collect(orgId);
  return NextResponse.json(
    {
      organization: data.organization,
      application: data.application,
      steps: data.steps,
      blockers: data.blockers,
      completionPct: data.completionPct,
      canSubmit: data.canSubmit,
      totals: data.totals,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAuth(req, "profile:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Adım kodu zorunludur." }, { status: 400 });
  }

  const [step] = await db
    .select({ id: onboardingSteps.id })
    .from(onboardingSteps)
    .where(
      and(
        eq(onboardingSteps.organizationId, auth.organizationId),
        eq(onboardingSteps.stepCode, parsed.data.stepCode)
      )
    )
    .limit(1);
  if (!step) {
    return NextResponse.json({ error: "Onboarding adımı bulunamadı." }, { status: 404 });
  }

  await db
    .update(onboardingSteps)
    .set({ note: parsed.data.note })
    .where(and(eq(onboardingSteps.id, step.id), eq(onboardingSteps.organizationId, auth.organizationId)));

  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req, "profile:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Geçersiz işlem." }, { status: 400 });
  }

  const [application] = await db
    .select()
    .from(onboardingApplications)
    .where(eq(onboardingApplications.organizationId, auth.organizationId))
    .limit(1);
  if (!application) {
    return NextResponse.json({ error: "Onboarding başvurusu bulunamadı." }, { status: 404 });
  }

  const data = await collect(auth.organizationId);

  if (parsed.data.action === "recheck") {
    await persistStepStatuses(auth.organizationId, data.steps, application.status);
    return NextResponse.json({
      ok: true,
      completionPct: data.completionPct,
      blockers: data.blockers,
      canSubmit: data.canSubmit,
    });
  }

  if (parsed.data.action === "withdraw") {
    if (application.status !== "incelemede") {
      return NextResponse.json({ error: "Yalnızca incelemedeki başvuru geri çekilebilir." }, { status: 409 });
    }
    await db
      .update(onboardingApplications)
      .set({ status: "taslak", submittedAt: null, updatedAt: new Date() })
      .where(eq(onboardingApplications.id, application.id));
    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "ONBOARDING_WITHDRAWN",
      entityType: "onboarding_application",
      entityId: application.id,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json({ ok: true, status: "taslak" });
  }

  // submit
  if (application.status === "onaylandi") {
    return NextResponse.json({ error: "Başvuru zaten onaylanmış." }, { status: 409 });
  }
  if (application.status === "incelemede") {
    return NextResponse.json({ error: "Başvuru zaten incelemede." }, { status: 409 });
  }
  if (!data.canSubmit) {
    return NextResponse.json(
      {
        error: "Başvuru için eksik adımlar var.",
        code: "ONBOARDING_INCOMPLETE",
        blockers: data.blockers,
      },
      { status: 422 }
    );
  }

  await db
    .update(onboardingApplications)
    .set({
      status: "incelemede",
      submittedAt: new Date(),
      completionPct: data.completionPct,
      currentStep: 10,
      updatedAt: new Date(),
    })
    .where(eq(onboardingApplications.id, application.id));

  await persistStepStatuses(auth.organizationId, data.steps, "incelemede");

  await db.insert(manufacturerStatusHistory).values({
    id: generateId("msh"),
    organizationId: auth.organizationId,
    previousStatus: data.organization?.status ?? null,
    newStatus: "incelemede",
    reason: "Üretici başvurusu portal üzerinden incelemeye gönderildi.",
    changedBy: auth.fullName,
  });
  await db
    .update(organizations)
    .set({ status: "incelemede", updatedAt: new Date() })
    .where(eq(organizations.id, auth.organizationId));

  await writeAuditLog({
    organizationId: auth.organizationId,
    userId: auth.userId,
    userEmail: auth.email,
    roleCode: auth.roleCode,
    action: "ONBOARDING_SUBMITTED",
    entityType: "onboarding_application",
    entityId: application.id,
    ipAddress: getClientIp(req),
    details: { completionPct: data.completionPct, blockerCount: data.blockers.length },
  });

  return NextResponse.json({ ok: true, status: "incelemede", completionPct: data.completionPct });
}

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

async function persistStepStatuses(
  organizationId: string,
  steps: { stepCode: string; autoCompleted: boolean; manualNote: string }[],
  applicationStatus: string
) {
  for (const step of steps) {
    const completed = step.stepCode === "approval" ? applicationStatus === "onaylandi" : step.autoCompleted;
    await db
      .update(onboardingSteps)
      .set({
        status: completed ? "tamamlandi" : "eksik",
        completedAt: completed ? new Date() : null,
      })
      .where(
        and(
          eq(onboardingSteps.organizationId, organizationId),
          eq(onboardingSteps.stepCode, step.stepCode)
        )
      );
  }
}

async function collect(organizationId: string) {
  const [orgRows, profileRows, contacts, docs, factories, productRows, audits, existingSteps] =
    await Promise.all([
      db.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1),
      db.select().from(manufacturerProfiles).where(eq(manufacturerProfiles.organizationId, organizationId)).limit(1),
      db.select({ id: manufacturerContacts.id }).from(manufacturerContacts).where(eq(manufacturerContacts.organizationId, organizationId)),
      db
        .select({
          scope: manufacturerDocuments.scope,
          categoryCode: manufacturerDocuments.categoryCode,
          status: manufacturerDocuments.status,
          expiryDate: manufacturerDocuments.expiryDate,
          fileId: manufacturerDocuments.fileId,
          title: manufacturerDocuments.title,
        })
        .from(manufacturerDocuments)
        .where(eq(manufacturerDocuments.organizationId, organizationId)),
      db
        .select({
          id: manufacturerFactories.id,
          monthlyCapacity: manufacturerFactories.monthlyCapacity,
        })
        .from(manufacturerFactories)
        .where(eq(manufacturerFactories.organizationId, organizationId)),
      db.select({ id: products.id }).from(products).where(eq(products.organizationId, organizationId)),
      db
        .select()
        .from(factoryAudits)
        .where(eq(factoryAudits.organizationId, organizationId))
        .orderBy(desc(factoryAudits.createdAt))
        .limit(1),
      db
        .select()
        .from(onboardingSteps)
        .where(eq(onboardingSteps.organizationId, organizationId))
        .orderBy(onboardingSteps.stepOrder),
    ]);

  const [application] = await db
    .select()
    .from(onboardingApplications)
    .where(eq(onboardingApplications.organizationId, organizationId))
    .limit(1);

  const auditResponses = audits[0]
    ? await db
        .select({
          selfDeclaration: factoryAuditResponses.selfDeclaration,
          selfScore: factoryAuditResponses.selfScore,
        })
        .from(factoryAuditResponses)
        .where(eq(factoryAuditResponses.auditId, audits[0].id))
    : [];

  const profile = profileRows[0] ?? null;
  const org = orgRows[0] ?? null;

  // --- Otomatik kontroller -------------------------------------------------
  const companyOk = Boolean(
    profile &&
      profile.legalName.trim().length > 2 &&
      profile.taxNumber.trim().length >= 10 &&
      profile.tradeRegistryNo.trim().length > 3 &&
      profile.city.trim().length > 1 &&
      profile.address.trim().length > 9 &&
      profile.mainSector.trim().length > 1
  );

  const contactsOk = contacts.length > 0;

  const legalDocs = docs.filter(
    (d) => d.scope === "firma" && Boolean(d.fileId) && ["onaylandi", "inceleniyor"].includes(d.status)
  );
  const legalDocsOk = legalDocs.length >= 2;

  const factoriesOk = factories.length > 0;

  const productsOk = productRows.length > 0;

  const validCertificates = docs.filter((d) => {
    if (d.scope !== "sertifika") return false;
    const rem = daysUntil(d.expiryDate);
    return d.status === "onaylandi" && (rem === null || rem >= 0);
  });
  const certificatesOk = validCertificates.length > 0;

  const capacityOk = factories.some((f) => Number(f.monthlyCapacity) > 0);

  const auditSelfOk =
    auditResponses.length >= 25 &&
    auditResponses.every((r) => (r.selfDeclaration ?? "").trim().length >= 15);

  const approvalOk = application?.status === "onaylandi";

  const checkMap: Record<string, { ok: boolean; detail: string }> = {
    account: {
      ok: Boolean(org && profile),
      detail: org ? `${org.code} hesabı ve firma profili mevcut` : "Hesap kaydı bulunamadı",
    },
    company: {
      ok: companyOk,
      detail: companyOk
        ? "Vergi no, ticaret sicil, adres ve sektör alanları dolu"
        : "Zorunlu firma alanlarından biri eksik (vergi no, ticaret sicil, adres, sektör)",
    },
    contacts: {
      ok: contactsOk,
      detail: contactsOk ? `${contacts.length} yetkili kişi tanımlı` : "En az bir yetkili kişi ekleyin",
    },
    legal_docs: {
      ok: legalDocsOk,
      detail: legalDocsOk
        ? `${legalDocs.length} yasal belge yüklü`
        : `Yüklenmiş yasal belge sayısı ${legalDocs.length}/2`,
    },
    factories: {
      ok: factoriesOk,
      detail: factoriesOk ? `${factories.length} üretim tesisi tanımlı` : "En az bir üretim tesisi ekleyin",
    },
    products: {
      ok: productsOk,
      detail: productsOk ? `${productRows.length} ürün kayıtlı` : "En az bir ürün ekleyin",
    },
    certificates: {
      ok: certificatesOk,
      detail: certificatesOk
        ? `${validCertificates.length} geçerli sertifika`
        : "Geçerlilik süresi dolmamış, onaylı sertifika yok",
    },
    capacity: {
      ok: capacityOk,
      detail: capacityOk ? "Aylık kapasite tanımlı" : "Fabrika aylık kapasitesi 0",
    },
    audit_self: {
      ok: auditSelfOk,
      detail: auditSelfOk
        ? "25 kriterin tamamı ön beyanla dolduruldu"
        : auditResponses.length === 0
          ? "25 kriterli ön beyan başlatılmadı"
          : `Ön beyan ${auditResponses.filter((r) => (r.selfDeclaration ?? "").trim().length >= 15).length}/25 kriterde tamamlandı`,
    },
    approval: {
      ok: approvalOk,
      detail: approvalOk ? "EXIMERA nihai onayı verildi" : "EXIMERA tarafından verilir",
    },
  };

  const autoSteps = Object.entries(checkMap)
    .filter(([code]) => code !== "approval")
    .map(([, v]) => v.ok);
  const completed = autoSteps.filter(Boolean).length;
  const completionPct = approvalOk
    ? 100
    : Math.min(90, Math.round((completed / autoSteps.length) * 90));

  // Kanonik 10 adım her zaman döner; DB'de eksik satır olsa bile başvuru kapısı doğru hesaplanır.
  const stepByCode = new Map(existingSteps.map((s) => [s.stepCode, s]));
  const steps = STEP_ORDER.map((code, index) => {
    const stored = stepByCode.get(code);
    return {
      id: stored?.id ?? `synthetic_${code}`,
      stepOrder: stored?.stepOrder ?? index + 1,
      stepCode: code,
      titleTr: STEP_TITLES[code],
      autoCompleted: checkMap[code]?.ok ?? false,
      detail: checkMap[code]?.detail ?? "",
      storedStatus: stored?.status ?? "bekliyor",
      manualNote: stored?.note ?? "",
      completedAt: stored?.completedAt ?? null,
    };
  });

  const blockers: Blocker[] = steps
    .filter((s) => s.stepCode !== "approval" && !s.autoCompleted)
    .map((s) => ({ stepCode: s.stepCode, titleTr: s.titleTr, detail: s.detail }));

  return {
    organization: org ? { id: org.id, code: org.code, status: org.status } : null,
    application,
    steps,
    blockers,
    completionPct,
    canSubmit: blockers.length === 0 && application?.status !== "onaylandi",
    totals: {
      contacts: contacts.length,
      legalDocs: legalDocs.length,
      factories: factories.length,
      products: productRows.length,
      validCertificates: validCertificates.length,
      auditDeclarations: auditResponses.filter((r) => (r.selfDeclaration ?? "").trim().length >= 15).length,
    },
  };
}
