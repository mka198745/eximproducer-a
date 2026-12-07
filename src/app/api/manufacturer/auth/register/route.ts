import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  manufacturerContacts,
  manufacturerFactories,
  manufacturerProfiles,
  manufacturerStatusHistory,
  notifications,
  onboardingApplications,
  onboardingSteps,
  organizationUsers,
  organizations,
  tasks,
  users,
} from "@/db/schema";
import {
  attachSessionCookie,
  createUserSession,
  getClientIp,
  writeAuditLog,
} from "@/lib/auth/session";
import { checkRateLimit, generateId, hashPassword } from "@/lib/security/crypto";
import { validatePassword } from "@/lib/security/policy";
import { getSecuritySettings } from "@/lib/settings";
import { logSecurityEvent } from "@/lib/security/events";

const registerSchema = z.object({
  fullName: z.string().trim().min(3, "Yetkili adı soyadı en az 3 karakter olmalıdır."),
  title: z.string().trim().optional().default("Firma Yetkilisi"),
  email: z.string().trim().email("Geçerli bir e-posta adresi girin."),
  phone: z.string().trim().min(7, "Geçerli bir telefon numarası girin."),
  password: z.string().min(8, "Parola en az 8 karakter olmalıdır.").max(128, "Parola çok uzun."),
  legalName: z.string().trim().min(3, "Firma unvanı zorunludur."),
  tradeBrand: z.string().trim().min(2, "Ticari marka zorunludur."),
  companyType: z.string().trim().optional().default("Anonim Şirket"),
  country: z.string().trim().min(2).default("Türkiye"),
  city: z.string().trim().min(2, "Şehir zorunludur."),
  address: z.string().trim().min(5, "Adres zorunludur."),
  website: z.string().trim().optional().default(""),
  foundedYear: z.coerce.number().int().min(1900).max(2026).optional(),
  tradeRegistryNo: z.string().trim().min(2, "Ticaret sicil numarası zorunludur."),
  taxNumber: z.string().trim().min(5, "Vergi numarası zorunludur."),
  mainSector: z.string().trim().min(2, "Ana üretim sektörü zorunludur."),
  subSectors: z.array(z.string()).optional().default([]),
  exportCountries: z.array(z.string()).optional().default([]),
  exportExperienceYears: z.coerce.number().int().min(0).max(150).optional().default(0),
  employeeCount: z.coerce.number().int().min(1).optional().default(10),
  factoryName: z.string().trim().optional().default(""),
  monthlyCapacity: z.coerce.number().min(0).optional().default(0),
  capacityUnit: z.string().trim().optional().default("Ton"),
  annualRevenueBand: z.string().trim().optional().default(""),
  presentationSummary: z.string().trim().optional().default(""),
  submitImmediately: z.boolean().optional().default(true),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`register:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    await logSecurityEvent({
      eventType: "RATE_LIMITED",
      severity: "warning",
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") ?? "",
      details: { scope: "register" },
    });
    return NextResponse.json(
      { error: "Çok fazla başvuru denemesi. Lütfen biraz bekleyin." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz istek gövdesi." }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Form alanlarını kontrol edin." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const email = data.email.toLowerCase();

  // Organizasyon parola politikası (system_settings) — kayıt aşamasında uygulanır.
  const policySettings = await getSecuritySettings(null);
  const policy = validatePassword(data.password, {
    settings: policySettings,
    email,
    fullName: data.fullName ?? "",
  });
  if (!policy.ok) {
    await logSecurityEvent({
      eventType: "PASSWORD_POLICY_REJECTED",
      severity: "info",
      ipAddress: ip,
      email,
      userAgent: req.headers.get("user-agent") ?? "",
      details: { scope: "register", errors: policy.errors },
    });
    return NextResponse.json(
      { error: "Parola politikasına uyulmadı.", code: "PASSWORD_POLICY", errors: policy.errors },
      { status: 422 }
    );
  }

  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing.length > 0) {
    return NextResponse.json(
      { error: "Bu e-posta adresi ile kayıtlı bir kullanıcı zaten mevcut." },
      { status: 409 }
    );
  }

  const orgId = generateId("org");
  const userId = generateId("usr");
  const codeSuffix = String(Math.floor(1000 + Math.random() * 9000));
  const orgCode = `EXM-MFG-${codeSuffix}`;
  const appNo = `EXM-ONB-${new Date().getUTCFullYear()}-${codeSuffix}`;
  const initialStatus = data.submitImmediately ? "incelemede" : "taslak";

  await db.insert(organizations).values({
    id: orgId,
    code: orgCode,
    legalName: data.legalName,
    tradeBrand: data.tradeBrand,
    status: initialStatus,
    isActive: true,
    country: data.country,
    city: data.city,
  });

  await db.insert(manufacturerProfiles).values({
    id: generateId("prof"),
    organizationId: orgId,
    legalName: data.legalName,
    tradeBrand: data.tradeBrand,
    companyType: data.companyType,
    country: data.country,
    city: data.city,
    address: data.address,
    website: data.website,
    foundedYear: data.foundedYear ?? null,
    tradeRegistryNo: data.tradeRegistryNo,
    taxNumber: data.taxNumber,
    mainSector: data.mainSector,
    subSectors: data.subSectors,
    exportCountries: data.exportCountries,
    exportExperienceYears: data.exportExperienceYears,
    employeeCount: data.employeeCount,
    factoryCount: 1,
    capacitySummary: data.monthlyCapacity
      ? `Aylık ${data.monthlyCapacity} ${data.capacityUnit}`
      : "Kapasite belgesi yüklenmeyi bekliyor.",
    annualRevenueBand: data.annualRevenueBand,
    email,
    phone: data.phone,
    presentationSummary: data.presentationSummary,
  });

  await db.insert(manufacturerContacts).values({
    id: generateId("cnt"),
    organizationId: orgId,
    fullName: data.fullName,
    title: data.title,
    department: "Yönetim",
    email,
    phone: data.phone,
    isPrimary: true,
    isAuthorizedSigner: true,
  });

  await db.insert(users).values({
    id: userId,
    email,
    passwordHash: hashPassword(data.password),
    fullName: data.fullName,
    phone: data.phone,
    title: data.title,
    isActive: true,
  });

  await db.insert(organizationUsers).values({
    id: generateId("ou"),
    organizationId: orgId,
    userId,
    roleCode: "manufacturer_owner",
    isDefault: true,
    isActive: true,
  });

  if (data.factoryName) {
    await db.insert(manufacturerFactories).values({
      id: generateId("fac"),
      organizationId: orgId,
      code: "TES-01",
      name: data.factoryName,
      country: data.country,
      city: data.city,
      address: data.address,
      productGroups: [data.mainSector],
      monthlyCapacity: data.monthlyCapacity,
      annualCapacity: data.monthlyCapacity * 12,
      capacityUnit: data.capacityUnit,
    });
  }

  await db.insert(onboardingApplications).values({
    id: generateId("onb"),
    organizationId: orgId,
    applicationNo: appNo,
    status: initialStatus,
    currentStep: data.submitImmediately ? 4 : 2,
    completionPct: data.submitImmediately ? 50 : 25,
    submittedAt: data.submitImmediately ? new Date() : null,
    reviewerNote: "Yasal belgelerinizi ve 25 kriterli denetim ön beyanınızı tamamladıktan sonra EXIMERA yöneticisi nihai onayı verecektir.",
  });

  const stepDefs = [
    [1, "account", "Hesap oluşturma", "tamamlandi"],
    [2, "company", "Firma bilgileri", "tamamlandi"],
    [3, "contacts", "Yetkili kişi bilgileri", "tamamlandi"],
    [4, "legal_docs", "Yasal belgeler", "bekliyor"],
    [5, "factories", "Üretim tesisi bilgileri", data.factoryName ? "tamamlandi" : "bekliyor"],
    [6, "products", "Ürün ve kategori bilgileri", "bekliyor"],
    [7, "certificates", "Sertifikalar", "bekliyor"],
    [8, "capacity", "Kapasite bilgileri", data.monthlyCapacity > 0 ? "tamamlandi" : "bekliyor"],
    [9, "audit_self", "Fabrika denetim ön beyanı", "bekliyor"],
    [10, "approval", "EXIMERA nihai onayı", "bekliyor"],
  ] as const;

  for (const [stepOrder, stepCode, titleTr, status] of stepDefs) {
    await db.insert(onboardingSteps).values({
      id: generateId("ost"),
      organizationId: orgId,
      stepOrder,
      stepCode,
      titleTr,
      status,
      completedAt: status === "tamamlandi" ? new Date() : null,
    });
  }

  await db.insert(manufacturerStatusHistory).values({
    id: generateId("msh"),
    organizationId: orgId,
    previousStatus: null,
    newStatus: initialStatus,
    reason: "Portal üzerinden yeni üretici başvurusu oluşturuldu.",
    changedBy: data.fullName,
  });

  const dueStr = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await db.insert(tasks).values([
    {
      id: generateId("tsk"),
      organizationId: orgId,
      title: "Zorunlu yasal belgeleri yükleyin (Ticaret Sicil, Vergi Levhası, İmza Sirküleri)",
      module: "belge",
      relatedRef: appNo,
      priority: "kritik",
      status: "acik",
      assignedToName: data.fullName,
      dueDate: dueStr,
      source: "eximera",
    },
    {
      id: generateId("tsk"),
      organizationId: orgId,
      title: "25 kriterli fabrika denetim ön beyanını doldurun",
      module: "denetim",
      relatedRef: appNo,
      priority: "yuksek",
      status: "acik",
      assignedToName: data.fullName,
      dueDate: dueStr,
      source: "eximera",
    },
  ]);

  await db.insert(notifications).values({
    id: generateId("ntf"),
    organizationId: orgId,
    type: "bilgi",
    title: `EXIMERA Üretici Başvurunuz Alındı (${appNo})`,
    body: "Hoş geldiniz! Nihai onay EXIMERA yöneticisi tarafından belgeleriniz ve fabrika denetim ön beyanınız incelendikten sonra verilecektir.",
    linkUrl: "/uretici/panel/belgeler",
  });

  const { token, expiresAt } = await createUserSession({
    userId,
    organizationId: orgId,
    ipAddress: ip,
    userAgent: req.headers.get("user-agent") ?? "",
  });

  await writeAuditLog({
    organizationId: orgId,
    userId,
    userEmail: email,
    roleCode: "manufacturer_owner",
    action: "ORGANIZATION_REGISTERED",
    entityType: "organization",
    entityId: orgId,
    ipAddress: ip,
    details: { orgCode, appNo },
  });

  const res = NextResponse.json(
    {
      ok: true,
      applicationNo: appNo,
      organizationCode: orgCode,
      // Header fallback for cookie-blocked contexts (same contract as /login).
      token,
      expiresAt: expiresAt.toISOString(),
    },
    { status: 201 }
  );
  attachSessionCookie(res, token, expiresAt, req);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
