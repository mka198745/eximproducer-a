import {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// ============================================================================
// 1. ORGANIZATIONS, PROFILES, USERS & RBAC
// ============================================================================

export const organizations = pgTable("organizations", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(), // e.g. EXM-MFG-0001
  legalName: text("legal_name").notNull(),
  tradeBrand: text("trade_brand").notNull(),
  status: text("status").notNull().default("taslak"),
  // taslak | basvuru_tamamlandi | belge_eksik | incelemede | revizyon_istendi | denetim_bekliyor | onaylandi | kosullu_onaylandi | reddedildi | askiya_alindi
  isActive: boolean("is_active").notNull().default(true),
  country: text("country").notNull().default("Türkiye"),
  city: text("city").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const manufacturerProfiles = pgTable(
  "manufacturer_profiles",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .unique()
      .references(() => organizations.id, { onDelete: "cascade" }),
    legalName: text("legal_name").notNull(),
    tradeBrand: text("trade_brand").notNull(),
    companyType: text("company_type").notNull().default("Anonim Şirket"),
    country: text("country").notNull().default("Türkiye"),
    city: text("city").notNull().default(""),
    address: text("address").notNull().default(""),
    website: text("website").default(""),
    foundedYear: integer("founded_year"),
    tradeRegistryNo: text("trade_registry_no").notNull().default(""),
    taxNumber: text("tax_number").notNull().default(""),
    taxOffice: text("tax_office").default(""),
    mainSector: text("main_sector").notNull().default(""),
    subSectors: jsonb("sub_sectors").$type<string[]>().notNull().default([]),
    exportCountries: jsonb("export_countries").$type<string[]>().notNull().default([]),
    exportExperienceYears: integer("export_experience_years").default(0),
    employeeCount: integer("employee_count").default(0),
    factoryCount: integer("factory_count").default(1),
    capacitySummary: text("capacity_summary").default(""),
    annualRevenueBand: text("annual_revenue_band").default(""), // Restricted to owner/finance
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    presentationSummary: text("presentation_summary").default(""),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_mfg_profiles_org").on(t.organizationId)]
);

export const manufacturerContacts = pgTable(
  "manufacturer_contacts",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    title: text("title").notNull(),
    department: text("department").notNull().default("Yönetim"),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
    isAuthorizedSigner: boolean("is_authorized_signer").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_mfg_contacts_org").on(t.organizationId)]
);

export const manufacturerStatusHistory = pgTable(
  "manufacturer_status_history",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    previousStatus: text("previous_status"),
    newStatus: text("new_status").notNull(),
    reason: text("reason").default(""),
    changedBy: text("changed_by").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_mfg_status_hist_org").on(t.organizationId)]
);

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    fullName: text("full_name").notNull(),
    phone: text("phone").default(""),
    title: text("title").default(""),
    isActive: boolean("is_active").notNull().default(true),
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: timestamp("locked_until"),
    lastLoginAt: timestamp("last_login_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("idx_users_email").on(t.email)]
);

export const roles = pgTable("roles", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  // manufacturer_owner | sales_manager | production_manager | quality_manager | warehouse_manager | logistics_coordinator | finance_manager | document_controller | employee
  name: text("name").notNull(),
  nameTr: text("name_tr").notNull(),
  description: text("description").notNull().default(""),
  isSystem: boolean("is_system").notNull().default(true),
});

export const permissions = pgTable("permissions", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  module: text("module").notNull(),
  nameTr: text("name_tr").notNull(),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    id: text("id").primaryKey(),
    roleId: text("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionCode: text("permission_code").notNull(),
  },
  (t) => [index("idx_role_perms_role").on(t.roleId)]
);

export const organizationUsers = pgTable(
  "organization_users",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleCode: text("role_code").notNull(),
    customPermissions: jsonb("custom_permissions").$type<string[]>().default([]),
    isDefault: boolean("is_default").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("idx_org_users_org").on(t.organizationId),
    index("idx_org_users_user").on(t.userId),
    uniqueIndex("idx_org_users_unique").on(t.organizationId, t.userId),
  ]
);

export const userSessions = pgTable(
  "user_sessions",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ipAddress: text("ip_address").default(""),
    userAgent: text("user_agent").default(""),
    expiresAt: timestamp("expires_at").notNull(),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("idx_sessions_user").on(t.userId),
    index("idx_sessions_token").on(t.tokenHash),
  ]
);

// One-shot handoff/claim nonces (120s TTL). Lets a browser that blocks
// third-party cookies (iframe previews) exchange a session for a `?kt=` token
// that the claim endpoint converts into a partitioned session cookie.
export const manufacturerAuthNonces = pgTable(
  "manufacturer_auth_nonces",
  {
    id: text("id").primaryKey(),
    nonceHash: text("nonce_hash").notNull().unique(),
    sessionId: text("session_id")
      .notNull()
      .references(() => userSessions.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    organizationId: text("organization_id").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    consumedAt: timestamp("consumed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_mfg_auth_nonces_hash").on(t.nonceHash)]
);

export const invitations = pgTable(
  "invitations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    fullName: text("full_name").notNull(),
    roleCode: text("role_code").notNull(),
    status: text("status").notNull().default("bekliyor"), // bekliyor | kabul_edildi | iptal | suresi_doldu
    invitedBy: text("invited_by").notNull(),
    tokenHash: text("token_hash").unique(), // sha256 of the one-shot invite token (raw never stored)
    note: text("note").notNull().default(""),
    acceptedAt: timestamp("accepted_at"),
    acceptedUserId: text("accepted_user_id"),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_invitations_org").on(t.organizationId)]
);

// ============================================================================
// 2. ONBOARDING, FILE STORAGE, DOCUMENTS & CERTIFICATES
// ============================================================================

export const onboardingApplications = pgTable(
  "onboarding_applications",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .unique()
      .references(() => organizations.id, { onDelete: "cascade" }),
    applicationNo: text("application_no").notNull().unique(),
    status: text("status").notNull().default("taslak"),
    currentStep: integer("current_step").notNull().default(1),
    completionPct: integer("completion_pct").notNull().default(10),
    reviewerNote: text("reviewer_note").default(""),
    submittedAt: timestamp("submitted_at"),
    approvedAt: timestamp("approved_at"),
    approvedBy: text("approved_by"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_onboarding_org").on(t.organizationId)]
);

export const onboardingSteps = pgTable(
  "onboarding_steps",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    stepOrder: integer("step_order").notNull(),
    stepCode: text("step_code").notNull(),
    titleTr: text("title_tr").notNull(),
    status: text("status").notNull().default("bekliyor"), // bekliyor | tamamlandi | eksik | onaylandi
    completedAt: timestamp("completed_at"),
    note: text("note").default(""),
  },
  (t) => [index("idx_onboarding_steps_org").on(t.organizationId)]
);

export const storedFiles = pgTable(
  "stored_files",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    folder: text("folder").notNull(), // legal | certificates | factories | audits | products | orders | samples | production | quality | packaging | invoices
    storagePath: text("storage_path").notNull(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").default(""),
    uploadedBy: text("uploaded_by").notNull(),
    relatedOrderId: text("related_order_id"),
    relatedProductId: text("related_product_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_stored_files_org").on(t.organizationId)]
);

export const manufacturerDocuments = pgTable(
  "manufacturer_documents",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("firma"), // firma | urun | sertifika
    categoryCode: text("category_code").notNull(),
    categoryNameTr: text("category_name_tr").notNull(),
    title: text("title").notNull(),
    documentNo: text("document_no").default(""),
    issuer: text("issuer").default(""),
    issueDate: text("issue_date"),
    expiryDate: text("expiry_date"),
    status: text("status").notNull().default("inceleniyor"), // yuklenmedi | inceleniyor | onaylandi | revizyon_istendi | suresi_doldu
    isMandatory: boolean("is_mandatory").notNull().default(false),
    mandatoryForProductIds: jsonb("mandatory_for_product_ids").$type<string[]>().default([]),
    currentVersion: integer("current_version").notNull().default(1),
    fileId: text("file_id").references(() => storedFiles.id, { onDelete: "set null" }),
    relatedProductId: text("related_product_id"),
    renewalRequested: boolean("renewal_requested").notNull().default(false),
    verificationNote: text("verification_note").default(""),
    verifiedBy: text("verified_by"),
    verifiedAt: timestamp("verified_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_mfg_docs_org").on(t.organizationId)]
);

export const documentVersions = pgTable(
  "document_versions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    documentId: text("document_id")
      .notNull()
      .references(() => manufacturerDocuments.id, { onDelete: "cascade" }),
    versionNo: integer("version_no").notNull(),
    fileId: text("file_id").references(() => storedFiles.id, { onDelete: "set null" }),
    fileName: text("file_name").notNull(),
    changeNote: text("change_note").default(""),
    uploadedBy: text("uploaded_by").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_doc_versions_doc").on(t.documentId)]
);

// ============================================================================
// 3. FACTORIES & PRODUCTION CAPACITY
// ============================================================================

export const manufacturerFactories = pgTable(
  "manufacturer_factories",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    country: text("country").notNull().default("Türkiye"),
    city: text("city").notNull(),
    address: text("address").notNull(),
    productionAreaSqm: integer("production_area_sqm").notNull().default(0),
    warehouseAreaSqm: integer("warehouse_area_sqm").notNull().default(0),
    productGroups: jsonb("product_groups").$type<string[]>().notNull().default([]),
    machinerySummary: text("machinery_summary").default(""),
    monthlyCapacity: doublePrecision("monthly_capacity").notNull().default(0),
    annualCapacity: doublePrecision("annual_capacity").notNull().default(0),
    capacityUnit: text("capacity_unit").notNull().default("Ton"),
    currentUtilizationPct: doublePrecision("current_utilization_pct").notNull().default(0),
    shiftPattern: text("shift_pattern").notNull().default("2 Vardiya (16 Saat/Gün)"),
    workingDaysPerWeek: integer("working_days_per_week").notNull().default(6),
    maintenanceStatus: text("maintenance_status").notNull().default("aktif"), // aktif | planli_bakim | kismi_bakim
    nextMaintenanceDate: text("next_maintenance_date"),
    imageUrl: text("image_url").default("/images/factory-kocaeli.png"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_factories_org").on(t.organizationId)]
);

export const factoryProductionLines = pgTable(
  "factory_production_lines",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    factoryId: text("factory_id")
      .notNull()
      .references(() => manufacturerFactories.id, { onDelete: "cascade" }),
    lineCode: text("line_code").notNull(),
    name: text("name").notNull(),
    productGroup: text("product_group").notNull(),
    machineryList: text("machinery_list").default(""),
    monthlyCapacity: doublePrecision("monthly_capacity").notNull().default(0),
    allocatedCapacity: doublePrecision("allocated_capacity").notNull().default(0),
    unit: text("unit").notNull().default("Ton"),
    shifts: integer("shifts").notNull().default(2),
    status: text("status").notNull().default("calisiyor"), // calisiyor | bakimda | bosta
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_prod_lines_org").on(t.organizationId)]
);

export const productionCapacityHistory = pgTable(
  "production_capacity_history",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    factoryId: text("factory_id")
      .notNull()
      .references(() => manufacturerFactories.id, { onDelete: "cascade" }),
    lineId: text("line_id"),
    previousMonthlyCapacity: doublePrecision("previous_monthly_capacity").notNull(),
    newMonthlyCapacity: doublePrecision("new_monthly_capacity").notNull(),
    previousAllocated: doublePrecision("previous_allocated").notNull(),
    newAllocated: doublePrecision("new_allocated").notNull(),
    reason: text("reason").notNull(),
    changedBy: text("changed_by").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_cap_hist_org").on(t.organizationId)]
);

// ============================================================================
// 4. 25-CRITERIA FACTORY AUDIT SYSTEM
// ============================================================================

export const factoryAuditCriteria = pgTable("factory_audit_criteria", {
  id: text("id").primaryKey(),
  orderNo: integer("order_no").notNull().unique(),
  sectionTr: text("section_tr").notNull(),
  titleTr: text("title_tr").notNull(),
  descriptionTr: text("description_tr").notNull(),
  weight: doublePrecision("weight").notNull().default(4), // 25 * 4 = 100
  isActive: boolean("is_active").notNull().default(true),
});

export const factoryAudits = pgTable(
  "factory_audits",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    factoryId: text("factory_id")
      .notNull()
      .references(() => manufacturerFactories.id, { onDelete: "cascade" }),
    auditNo: text("audit_no").notNull().unique(),
    auditType: text("audit_type").notNull().default("periyodik"), // onboarding | periyodik | takip
    status: text("status").notNull().default("on_beyan"), // on_beyan | incelemede | tamamlandi | capa_bekliyor
    auditDate: text("audit_date").notNull(),
    auditorName: text("auditor_name").default("EXIMERA Baş Denetçisi"),
    selfScore100: doublePrecision("self_score_100").notNull().default(0),
    auditorScore100: doublePrecision("auditor_score_100").notNull().default(0),
    summaryNote: text("summary_note").default(""),
    submittedAt: timestamp("submitted_at"),
    reviewedAt: timestamp("reviewed_at"),
    reviewedBy: text("reviewed_by"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_audits_org").on(t.organizationId)]
);

export const factoryAuditResponses = pgTable(
  "factory_audit_responses",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    auditId: text("audit_id")
      .notNull()
      .references(() => factoryAudits.id, { onDelete: "cascade" }),
    criterionId: text("criterion_id")
      .notNull()
      .references(() => factoryAuditCriteria.id, { onDelete: "cascade" }),
    orderNo: integer("order_no").notNull(),
    selfDeclaration: text("self_declaration").default(""),
    selfScore: integer("self_score").notNull().default(0), // 0-5
    evidenceRef: text("evidence_ref").default(""),
    photoRef: text("photo_ref").default(""),
    auditorScore: integer("auditor_score"), // 0-5 (nullable until audited)
    auditorComment: text("auditor_comment").default(""),
    nonConformity: text("non_conformity").default(""),
    correctiveAction: text("corrective_action").default(""),
    capaStatus: text("capa_status").default("yok"), // yok | acik | kapandi
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("idx_audit_resp_audit").on(t.auditId),
    index("idx_audit_resp_org").on(t.organizationId),
  ]
);

// ============================================================================
// 5. PRODUCT CATALOG & VERSIONING
// ============================================================================

export const productCategories = pgTable("product_categories", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameTr: text("name_tr").notNull(),
  subCategories: jsonb("sub_categories").$type<string[]>().notNull().default([]),
  specFields: jsonb("spec_fields").$type<string[]>().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
});

export const products = pgTable(
  "products",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    categoryCode: text("category_code").notNull(),
    categoryNameTr: text("category_name_tr").notNull(),
    subCategory: text("sub_category").default(""),
    description: text("description").default(""),
    specifications: jsonb("specifications").$type<Record<string, string>>().notNull().default({}),
    hsCode: text("hs_code").notNull(),
    gtipCode: text("gtip_code").default(""),
    originCountry: text("origin_country").notNull().default("Türkiye"),
    brand: text("brand").default(""),
    model: text("model").default(""),
    productionStandard: text("production_standard").default(""),
    qualityStandard: text("quality_standard").default(""),
    packagingType: text("packaging_type").notNull().default("Palet / Rulo"),
    unit: text("unit").notNull().default("Ton"),
    moq: doublePrecision("moq").notNull().default(1),
    monthlyCapacity: doublePrecision("monthly_capacity").notNull().default(0),
    annualCapacity: doublePrecision("annual_capacity").notNull().default(0),
    leadTimeDays: integer("lead_time_days").notNull().default(21),
    sampleLeadTimeDays: integer("sample_lead_time_days").notNull().default(7),
    imageUrl: text("image_url").default("/images/product-steel-wire.png"),
    hasTds: boolean("has_tds").notNull().default(false),
    hasCoa: boolean("has_coa").notNull().default(false),
    hasSds: boolean("has_sds").notNull().default(false),
    requiredCertificates: jsonb("required_certificates").$type<string[]>().default([]),
    status: text("status").notNull().default("aktif"), // aktif | taslak | sertifika_askida | pasif
    currentVersion: integer("current_version").notNull().default(1),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_products_org").on(t.organizationId)]
);

export const productVersions = pgTable(
  "product_versions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    versionNo: integer("version_no").notNull(),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    changeSummary: text("change_summary").notNull().default("İlk versiyon"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_prod_versions_prod").on(t.productId)]
);

// ============================================================================
// 6. RFQ & SUPPLIER QUOTES (ZERO END-BUYER IDENTITY!)
// ============================================================================

export const rfqs = pgTable(
  "rfqs",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    rfqCode: text("rfq_code").notNull(), // EXM-RFQ-2025-XXXX (assigned exclusively to org)
    externalCoreRef: text("external_core_ref").default(""),
    productName: text("product_name").notNull(),
    categoryNameTr: text("category_name_tr").notNull(),
    technicalSpec: text("technical_spec").notNull(),
    hsCode: text("hs_code").default(""),
    quantity: doublePrecision("quantity").notNull(),
    unit: text("unit").notNull().default("Ton"),
    destinationCountry: text("destination_country").notNull(), // Country/Port only - NEVER buyer identity
    destinationPort: text("destination_port").notNull(),
    requestedIncoterm: text("requested_incoterm").notNull().default("FOB"),
    targetDeliveryDate: text("target_delivery_date").notNull(),
    packagingRequirement: text("packaging_requirement").default(""),
    qualityRequirement: text("quality_requirement").default(""),
    certificateRequirements: jsonb("certificate_requirements").$type<string[]>().default([]),
    quoteDeadline: text("quote_deadline").notNull(),
    attachmentNotes: text("attachment_notes").default(""),
    status: text("status").notNull().default("bekliyor"), // bekliyor | teklif_hazirlaniyor | teklif_verildi | revizyon_istendi | kabul_edildi | reddedildi | suresi_doldu
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_rfqs_org").on(t.organizationId)]
);

export const supplierQuotes = pgTable(
  "supplier_quotes",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    rfqId: text("rfq_id")
      .notNull()
      .references(() => rfqs.id, { onDelete: "cascade" }),
    rfqCode: text("rfq_code").notNull(),
    quoteNo: text("quote_no").notNull(),
    currentVersion: integer("current_version").notNull().default(1),
    currency: text("currency").notNull().default("USD"),
    unitPrice: doublePrecision("unit_price").notNull(),
    exwPrice: doublePrecision("exw_price"),
    fcaPrice: doublePrecision("fca_price"),
    fobPrice: doublePrecision("fob_price"),
    otherIncoterm: text("other_incoterm").default(""),
    otherIncotermPrice: doublePrecision("other_incoterm_price"),
    totalAmount: doublePrecision("total_amount").notNull(),
    moq: doublePrecision("moq").notNull().default(1),
    leadTimeDays: integer("lead_time_days").notNull(),
    sampleCost: doublePrecision("sample_cost").notNull().default(0),
    packagingCost: doublePrecision("packaging_cost").notNull().default(0),
    paymentTerms: text("payment_terms").notNull(),
    validUntil: text("valid_until").notNull(),
    technicalExceptions: text("technical_exceptions").default(""),
    notes: text("notes").default(""),
    eximeraFeedback: text("eximera_feedback").default(""),
    status: text("status").notNull().default("yeni"),
    // yeni | inceleniyor | revizyon_istendi | yeniden_teklif_bekleniyor | kabul_edildi | reddedildi | suresi_doldu | iptal_edildi
    submittedBy: text("submitted_by").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_quotes_org").on(t.organizationId)]
);

export const quoteVersions = pgTable(
  "quote_versions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    quoteId: text("quote_id")
      .notNull()
      .references(() => supplierQuotes.id, { onDelete: "cascade" }),
    versionNo: integer("version_no").notNull(),
    unitPrice: doublePrecision("unit_price").notNull(),
    exwPrice: doublePrecision("exw_price"),
    fcaPrice: doublePrecision("fca_price"),
    fobPrice: doublePrecision("fob_price"),
    totalAmount: doublePrecision("total_amount").notNull(),
    leadTimeDays: integer("lead_time_days").notNull(),
    paymentTerms: text("payment_terms").notNull(),
    validUntil: text("valid_until").notNull(),
    changeReason: text("change_reason").default(""),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_quote_versions_quote").on(t.quoteId)]
);

// ============================================================================
// 7. PURCHASE ORDERS (EXM-PO-YYYY-XXXXXX — ZERO BUYER OR SALES PRICE FIELDS!)
// ============================================================================

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull().unique(), // EXM-PO-2025-XXXXXX
    externalCoreOrderId: text("external_core_order_id").default(""),
    rfqId: text("rfq_id"),
    productId: text("product_id"),
    productVersionNo: integer("product_version_no").notNull().default(1),
    productCode: text("product_code").notNull(),
    productName: text("product_name").notNull(),
    lockedTechnicalSpec: text("locked_technical_spec").notNull(), // Protected immutable snapshot
    quantity: doublePrecision("quantity").notNull(),
    unit: text("unit").notNull().default("Ton"),
    unitPurchasePrice: doublePrecision("unit_purchase_price").notNull(), // EXIMERA -> Manufacturer PO price only
    totalContractAmount: doublePrecision("total_contract_amount").notNull(),
    currency: text("currency").notNull().default("USD"),
    incoterm: text("incoterm").notNull().default("FOB"),
    paymentTerms: text("payment_terms").notNull(),
    productionStartDate: text("production_start_date").notNull(),
    productionEndDate: text("production_end_date").notNull(),
    confirmedDeliveryDate: text("confirmed_delivery_date").notNull(),
    packagingConditions: text("packaging_conditions").default(""),
    qualityRequirements: text("quality_requirements").default(""),
    destinationCountry: text("destination_country").notNull(), // Country/Port only
    destinationPort: text("destination_port").notNull(),
    manufacturerResponsibilities: text("manufacturer_responsibilities").default(""),
    sampleRequired: boolean("sample_required").notNull().default(true),
    sampleApproved: boolean("sample_approved").notNull().default(false),
    sampleExceptionGranted: boolean("sample_exception_granted").notNull().default(false),
    sampleExceptionNote: text("sample_exception_note").default(""),
    status: text("status").notNull().default("onay_bekliyor"),
    // onay_bekliyor | onaylandi | revizyon_talep_edildi | numune_surecinde | uretimde | gecikmede | kalite_kontrolde | paketlemede | yuklemeye_hazir | tamamlandi | kapasite_yetersiz
    progressPct: integer("progress_pct").notNull().default(0),
    currentStage: text("current_stage").notNull().default("Sipariş onayı"),
    factoryId: text("factory_id"),
    lineId: text("line_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_po_org").on(t.organizationId)]
);

export const orderStatusHistory = pgTable(
  "order_status_history",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    previousStatus: text("previous_status"),
    newStatus: text("new_status").notNull(),
    note: text("note").default(""),
    actorName: text("actor_name").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_po_hist_order").on(t.orderId)]
);

export const orderDocuments = pgTable(
  "order_documents",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    docType: text("doc_type").notNull(), // Commercial Invoice | Packing List | Certificate of Origin | COA | COC | Fumigation | Phytosanitary | Health Certificate | Product Test Report | Teknik Şartname | Ürün Kalite Raporu
    isMandatory: boolean("is_mandatory").notNull().default(true),
    status: text("status").notNull().default("bekliyor"), // bekliyor | yuklendi | inceleniyor | revizyon_istendi | onaylandi
    documentNo: text("document_no").default(""),
    documentDate: text("document_date"),
    versionNo: integer("version_no").notNull().default(1),
    fileId: text("file_id").references(() => storedFiles.id, { onDelete: "set null" }),
    fileName: text("file_name").default(""),
    ocrExtractedData: jsonb("ocr_extracted_data").$type<Record<string, string>>(),
    ocrHumanVerified: boolean("ocr_human_verified").notNull().default(false),
    ocrVerifiedBy: text("ocr_verified_by"),
    revisionNote: text("revision_note").default(""),
    dueDate: text("due_date"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("idx_order_docs_org").on(t.organizationId),
    index("idx_order_docs_order").on(t.orderId),
  ]
);

// ============================================================================
// 8. SAMPLES, PRODUCTION PLANNING, WIP & DELAYS
// ============================================================================

export const sampleRecords = pgTable(
  "sample_records",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    sampleCode: text("sample_code").notNull(),
    productName: text("product_name").notNull(),
    productVersionNo: integer("product_version_no").notNull().default(1),
    sampleVersionNo: integer("sample_version_no").notNull().default(1),
    plannedReadyDate: text("planned_ready_date").notNull(),
    sentDate: text("sent_date"),
    courierName: text("courier_name").default(""),
    trackingNo: text("tracking_no").default(""),
    technicalSpecs: text("technical_specs").default(""),
    testResults: text("test_results").default(""),
    photoRef: text("photo_ref").default(""),
    status: text("status").notNull().default("hazirlaniyor"),
    // hazirlaniyor | gonderilmeye_hazir | gonderildi | inceleniyor | revizyon_istendi | onaylandi | reddedildi
    revisionNote: text("revision_note").default(""),
    approvedAt: timestamp("approved_at"),
    approvedBy: text("approved_by"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_samples_org").on(t.organizationId)]
);

export const productionUpdates = pgTable(
  "production_updates",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    stageCode: text("stage_code").notNull(),
    stageNameTr: text("stage_name_tr").notNull(),
    stageOrder: integer("stage_order").notNull(),
    plannedStart: text("planned_start"),
    actualStart: text("actual_start"),
    plannedEnd: text("planned_end"),
    actualEnd: text("actual_end"),
    completionPct: integer("completion_pct").notNull().default(0),
    producedQty: doublePrecision("produced_qty").notNull().default(0),
    remainingQty: doublePrecision("remaining_qty").notNull().default(0),
    unit: text("unit").notNull().default("Ton"),
    note: text("note").default(""),
    delayReason: text("delay_reason").default(""),
    mediaRef: text("media_ref").default(""),
    updatedBy: text("updated_by").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("idx_prod_updates_org").on(t.organizationId),
    index("idx_prod_updates_order").on(t.orderId),
  ]
);

export const productionDelays = pgTable(
  "production_delays",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    originalEndDate: text("original_end_date").notNull(),
    estimatedNewEndDate: text("estimated_new_end_date").notNull(),
    delayDays: integer("delay_days").notNull(),
    reasonCategory: text("reason_category").notNull(), // hammadde | makine_arizasi | kalite_revizyon | enerji | isgucu | diger
    reasonDetail: text("reason_detail").notNull(),
    affectedOrders: text("affected_orders").default(""),
    alternativePlan: text("alternative_plan").default(""),
    notifiedEximera: boolean("notified_eximera").notNull().default(true),
    status: text("status").notNull().default("acik"), // acik | onaylandi | telafi_edildi
    reportedBy: text("reported_by").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_prod_delays_org").on(t.organizationId)]
);

// ============================================================================
// 9. INTERNAL QUALITY & NCR / CAPA (Manufacturer Internal QC only)
// ============================================================================

export const qualityInspections = pgTable(
  "quality_inspections",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    inspectionNo: text("inspection_no").notNull(),
    inspectionType: text("inspection_type").notNull(),
    // hammadde_giris | uretim_ici | nihai_urun | paketleme | numune_test | laboratuvar | uygunluk
    inspectionDate: text("inspection_date").notNull(),
    inspectorName: text("inspector_name").notNull(),
    productName: text("product_name").notNull(),
    lotNumber: text("lot_number").notNull(),
    checkedQty: doublePrecision("checked_qty").notNull(),
    acceptedQty: doublePrecision("accepted_qty").notNull(),
    rejectedQty: doublePrecision("rejected_qty").notNull().default(0),
    unit: text("unit").notNull().default("Ton"),
    criteriaSummary: text("criteria_summary").default(""),
    testResults: text("test_results").default(""),
    result: text("result").notNull().default("kabul"), // kabul | sartli_kabul | red
    photoRef: text("photo_ref").default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_qc_org").on(t.organizationId)]
);

export const nonConformityReports = pgTable(
  "non_conformity_reports",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    ncrNumber: text("ncr_number").notNull(),
    productName: text("product_name").notNull(),
    lotNumber: text("lot_number").notNull(),
    severity: text("severity").notNull().default("orta"), // dusuk | orta | yuksek | kritik
    defectCategory: text("defect_category").notNull().default("Ölçüsel Sapma"),
    description: text("description").notNull(),
    rootCause: text("root_cause").default(""),
    correctiveAction: text("corrective_action").default(""),
    preventiveAction: text("preventive_action").default(""),
    ownerName: text("owner_name").notNull(),
    dueDate: text("due_date").notNull(),
    status: text("status").notNull().default("acik"), // acik | aksiyonda | dogrulama_bekliyor | kapandi
    closedBy: text("closed_by"),
    closedAt: timestamp("closed_at"),
    evidenceRef: text("evidence_ref").default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_ncr_org").on(t.organizationId)]
);

// ============================================================================
// 10. PACKAGING, EXIMERA LABELS & LOADING PREPARATION (No Forwarder Ops)
// ============================================================================

export const packagingPlans = pgTable(
  "packaging_plans",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    productCode: text("product_code").notNull(),
    productName: text("product_name").notNull(),
    originCountry: text("origin_country").notNull().default("Türkiye"),
    packagingType: text("packaging_type").notNull(),
    cartonCount: integer("carton_count").notNull().default(0),
    palletCount: integer("pallet_count").notNull().default(0),
    qtyPerCarton: doublePrecision("qty_per_carton").notNull().default(1),
    unit: text("unit").notNull().default("Kg"),
    netWeightKg: doublePrecision("net_weight_kg").notNull().default(0),
    grossWeightKg: doublePrecision("gross_weight_kg").notNull().default(0),
    lengthCm: doublePrecision("length_cm").notNull().default(100),
    widthCm: doublePrecision("width_cm").notNull().default(100),
    heightCm: doublePrecision("height_cm").notNull().default(100),
    totalCbm: doublePrecision("total_cbm").notNull().default(0),
    lotNumber: text("lot_number").notNull(),
    productionDate: text("production_date").notNull(),
    expiryDate: text("expiry_date"),
    labelSampleUploaded: boolean("label_sample_uploaded").notNull().default(false),
    eximeraLabelApproved: boolean("eximera_label_approved").notNull().default(false),
    status: text("status").notNull().default("planlandi"), // planlandi | etiket_onayi_bekliyor | paketleniyor | tamamlandi
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_pkg_org").on(t.organizationId)]
);

export const loadingPreparations = pgTable(
  "loading_preparations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    readyDate: text("ready_date").notNull(),
    cartonCount: integer("carton_count").notNull().default(0),
    palletCount: integer("pallet_count").notNull().default(0),
    netWeightKg: doublePrecision("net_weight_kg").notNull().default(0),
    grossWeightKg: doublePrecision("gross_weight_kg").notNull().default(0),
    loadingAddress: text("loading_address").notNull(),
    addressVerified: boolean("address_verified").notNull().default(false),
    checklist: jsonb("checklist")
      .$type<{ label: string; checked: boolean }[]>()
      .notNull()
      .default([]),
    containerNo: text("container_no").default(""),
    sealNo: text("seal_no").default(""),
    vehiclePlate: text("vehicle_plate").default(""),
    photoNotes: text("photo_notes").default(""),
    status: text("status").notNull().default("hazirlaniyor"), // hazirlaniyor | yuklemeye_hazir | yuklendi | cikis_yapildi
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_loading_org").on(t.organizationId)]
);

// ============================================================================
// 11. FINANCE, DYNAMIC PAYMENT MILESTONES & LEDGER
// ============================================================================

export const paymentMilestones = pgTable(
  "payment_milestones",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    milestoneOrder: integer("milestone_order").notNull(),
    titleTr: text("title_tr").notNull(), // e.g. Sipariş Onayı Avansı, AQL Kalite Raporu Onayı, Yükleme ve Evrak Teslimi
    triggerCondition: text("trigger_condition").notNull(),
    percentage: doublePrecision("percentage").notNull(),
    amount: doublePrecision("amount").notNull(),
    currency: text("currency").notNull().default("USD"),
    dueDate: text("due_date"),
    status: text("status").notNull().default("bekliyor"), // bekliyor | hak_edildi | talep_edildi | odendi
    paymentReference: text("payment_reference").default(""),
    paidAt: text("paid_at"),
  },
  (t) => [
    index("idx_milestones_org").on(t.organizationId),
    index("idx_milestones_order").on(t.orderId),
  ]
);

export const supplierInvoices = pgTable(
  "supplier_invoices",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    milestoneId: text("milestone_id"),
    poNumber: text("po_number").notNull(),
    invoiceNo: text("invoice_no").notNull(),
    invoiceDate: text("invoice_date").notNull(),
    dueDate: text("due_date").notNull(),
    amount: doublePrecision("amount").notNull(),
    paidAmount: doublePrecision("paid_amount").notNull().default(0),
    currency: text("currency").notNull().default("USD"),
    paymentTerms: text("payment_terms").default(""),
    status: text("status").notNull().default("inceleniyor"), // taslak | inceleniyor | onaylandi | kismi_odendi | odendi | revizyon_istendi
    paymentReference: text("payment_reference").default(""),
    fileId: text("file_id").references(() => storedFiles.id, { onDelete: "set null" }),
    missingDocsNote: text("missing_docs_note").default(""),
    notes: text("notes").default(""),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_invoices_org").on(t.organizationId)]
);

export const paymentRequests = pgTable(
  "payment_requests",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => supplierInvoices.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    requestedAmount: doublePrecision("requested_amount").notNull(),
    currency: text("currency").notNull().default("USD"),
    note: text("note").default(""),
    status: text("status").notNull().default("eximera_onayinda"), // eximera_onayinda | onaylandi | odendi | reddedildi
    requestedBy: text("requested_by").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_pay_req_org").on(t.organizationId)]
);

// ============================================================================
// 12. PERFORMANCE SCORECARD (12 Weighted Criteria)
// ============================================================================

export const performanceCriteria = pgTable("performance_criteria", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameTr: text("name_tr").notNull(),
  weight: doublePrecision("weight").notNull(),
  orderNo: integer("order_no").notNull(),
});

export const performanceScores = pgTable(
  "performance_scores",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    period: text("period").notNull(), // e.g. 2025-Q1 | 2025-Q2 | 2025-YILLIK
    criterionCode: text("criterion_code").notNull(),
    score: doublePrecision("score"), // NULL when insufficient data (never fabricated!)
    sampleSize: integer("sample_size").notNull().default(0),
    note: text("note").default(""),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_perf_scores_org").on(t.organizationId)]
);

// ============================================================================
// 13. TASKS, COMMUNICATION (ONLY WITH EXIMERA), NOTIFICATIONS
// ============================================================================

export const tasks = pgTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").default(""),
    module: text("module").notNull().default("genel"), // genel | belge | rfq | siparis | numune | uretim | kalite | paketleme | evrak | finans | denetim
    relatedRef: text("related_ref").default(""),
    priority: text("priority").notNull().default("orta"), // dusuk | orta | yuksek | kritik
    status: text("status").notNull().default("acik"), // acik | devam_ediyor | tamamlandi
    assignedToName: text("assigned_to_name").default("Firma Yetkilisi"),
    assignedRole: text("assigned_role").default(""),
    dueDate: text("due_date").notNull(),
    source: text("source").notNull().default("eximera"), // manuel | eximera | ai_agent | rule_engine
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_tasks_org").on(t.organizationId)]
);

export const conversations = pgTable(
  "conversations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelType: text("channel_type").notNull(), // siparis | rfq | teknik_revizyon | evrak | destek | toplanti_notu
    relatedRef: text("related_ref").default(""),
    subject: text("subject").notNull(),
    eximeraCounterpart: text("eximera_counterpart").notNull().default("EXIMERA Tedarik Operasyon Masası"),
    status: text("status").notNull().default("acik"), // acik | yanit_bekliyor | kapandi
    lastMessageAt: timestamp("last_message_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_conv_org").on(t.organizationId)]
);

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderSide: text("sender_side").notNull(), // uretici | eximera (NEVER end-buyer!)
    senderName: text("sender_name").notNull(),
    senderRole: text("sender_role").default(""),
    body: text("body").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_msgs_conv").on(t.conversationId)]
);

export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    type: text("type").notNull().default("bilgi"), // bilgi | uyari | kritik | basari | ai
    title: text("title").notNull(),
    body: text("body").notNull(),
    linkUrl: text("link_url").default("/uretici/panel/genel-bakis"),
    isRead: boolean("is_read").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_notif_org").on(t.organizationId)]
);

export const announcements = pgTable("announcements", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  category: text("category").notNull().default("Prosedür"),
  publishedAt: text("published_at").notNull(),
  isActive: boolean("is_active").notNull().default(true),
});

// ============================================================================
// 14. AI / DECISION INTELLIGENCE & RULE ENGINE
// ============================================================================

export const aiAgents = pgTable("ai_agents", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  nameTr: text("name_tr").notNull(),
  descriptionTr: text("description_tr").notNull(),
  requiredPermission: text("required_permission").default("dashboard:read"),
  capabilities: jsonb("capabilities").$type<string[]>().notNull().default([]),
  samplePrompts: jsonb("sample_prompts").$type<string[]>().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
});

export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    agentCode: text("agent_code").notNull().default("manufacturer_assistant"),
    title: text("title").notNull().default("Yeni Oturum"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_ai_conv_org").on(t.organizationId)]
);

export const aiMessages = pgTable(
  "ai_messages",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => aiConversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // user | assistant
    agentCode: text("agent_code").notNull(),
    content: text("content").notNull(),
    intent: text("intent"),
    entities: jsonb("entities").$type<Record<string, unknown>>(),
    explainability: jsonb("explainability").$type<{
      usedData: string[];
      executedRules: string[];
      calculation: string;
      result: string;
      missingData: string[];
      confidencePct: number;
      recommendedActions: { label: string; href?: string; actionType?: string; payload?: Record<string, unknown> }[];
    }>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_ai_msgs_conv").on(t.conversationId)]
);

export const aiKnowledgeDocuments = pgTable("ai_knowledge_documents", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  category: text("category").notNull(),
  titleTr: text("title_tr").notNull(),
  contentTr: text("content_tr").notNull(),
  keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
  versionNo: integer("version_no").notNull().default(1),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const aiRules = pgTable("ai_rules", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  nameTr: text("name_tr").notNull(),
  module: text("module").notNull(),
  conditionDescTr: text("condition_desc_tr").notNull(),
  conditionType: text("condition_type").notNull(),
  // production_delay | missing_order_doc | cert_expiry_30 | cert_expiry_60 | capacity_overload | sample_gate_block | ncr_open_critical | quote_deadline_soon
  thresholdValue: doublePrecision("threshold_value").default(0),
  actionDescTr: text("action_desc_tr").notNull(),
  severity: text("severity").notNull().default("uyari"), // bilgi | uyari | kritik
  priority: integer("priority").notNull().default(10),
  versionNo: integer("version_no").notNull().default(1),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const aiRuleExecutions = pgTable(
  "ai_rule_executions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ruleCode: text("rule_code").notNull(),
    ruleVersion: integer("rule_version").notNull().default(1),
    matchedCount: integer("matched_count").notNull().default(0),
    findings: jsonb("findings").$type<string[]>().notNull().default([]),
    status: text("status").notNull().default("basarili"), // basarili | hata
    errorMessage: text("error_message"),
    executedBy: text("executed_by").notNull().default("system"),
    executedAt: timestamp("executed_at").defaultNow().notNull(),
  },
  (t) => [index("idx_ai_rule_exec_org").on(t.organizationId)]
);

export const aiAlerts = pgTable(
  "ai_alerts",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ruleCode: text("rule_code").notNull(),
    severity: text("severity").notNull().default("uyari"),
    titleTr: text("title_tr").notNull(),
    detailTr: text("detail_tr").notNull(),
    relatedRef: text("related_ref").default(""),
    linkUrl: text("link_url").default("/uretici/panel/genel-bakis"),
    status: text("status").notNull().default("aktif"), // aktif | incelendi | cozuldu
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_ai_alerts_org").on(t.organizationId)]
);

export const aiActionApprovals = pgTable(
  "ai_action_approvals",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    agentCode: text("agent_code").notNull(),
    actionType: text("action_type").notNull(),
    titleTr: text("title_tr").notNull(),
    descriptionTr: text("description_tr").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    requiresHumanApproval: boolean("requires_human_approval").notNull().default(true),
    status: text("status").notNull().default("onay_bekliyor"), // onay_bekliyor | onaylandi | reddedildi | uygulandi
    requestedBy: text("requested_by").notNull(),
    decidedBy: text("decided_by"),
    decidedAt: timestamp("decided_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_ai_approvals_org").on(t.organizationId)]
);

// ============================================================================
// 15. EXIMERA CORE INTEGRATION, IDEMPOTENCY, AUDIT LOGS & MIGRATIONS
// ============================================================================

export const integrationEvents = pgTable(
  "integration_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    sourceSystem: text("source_system").notNull(), // EXIMERA_CORE | MANUFACTURER_PORTAL
    targetSystem: text("target_system").notNull(),
    eventType: text("event_type").notNull(), // PO_ASSIGNED | RFQ_ASSIGNED | QUOTE_SUBMITTED | WIP_UPDATED | DELAY_REPORTED | DOC_UPLOADED | INVOICE_SUBMITTED
    orderReference: text("order_reference").default(""),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    payloadVersion: text("payload_version").notNull().default("1.0"),
    status: text("status").notNull().default("basarili"), // bekliyor | isleniyor | basarili | hata | yeniden_deneniyor
    retryCount: integer("retry_count").notNull().default(0),
    strippedSensitiveFields: jsonb("stripped_sensitive_fields").$type<string[]>().default([]),
    payloadSummary: jsonb("payload_summary").$type<Record<string, unknown>>().default({}),
    errorMessage: text("error_message"),
    transferredAt: timestamp("transferred_at").defaultNow().notNull(),
  },
  (t) => [index("idx_int_events_org").on(t.organizationId)]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id"),
    userId: text("user_id"),
    userEmail: text("user_email").default(""),
    roleCode: text("role_code").default(""),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").default(""),
    ipAddress: text("ip_address").default(""),
    details: jsonb("details").$type<Record<string, unknown>>().default({}),
    severity: text("severity").notNull().default("info"), // info | warning | security
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("idx_audit_logs_org").on(t.organizationId)]
);

export const migrationHistory = pgTable("migration_history", {
  id: text("id").primaryKey(),
  version: text("version").notNull().unique(),
  description: text("description").notNull(),
  dialect: text("dialect").notNull().default("postgresql"),
  targetCompat: text("target_compat").notNull().default("sqlite,mysql,postgresql"),
  appliedAt: timestamp("applied_at").defaultNow().notNull(),
});

// ============================================================================
// SİSTEM: ayarlar, güvenlik olayları, entegrasyon nonce defteri
// ============================================================================

// organizationId = null → platform geneli varsayılan; aksi halde organizasyona özel override.
export const systemSettings = pgTable(
  "system_settings",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: jsonb("value").$type<unknown>().notNull(),
    descriptionTr: text("description_tr").notNull().default(""),
    updatedBy: text("updated_by").notNull().default(""),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("idx_sys_settings_org").on(t.organizationId, t.key)]
);

// Güvenlik olayları: audit_logs'tan ayrı, SIEM/uyarı odaklı akış.
export const securityEvents = pgTable(
  "security_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id"),
    userId: text("user_id"),
    eventType: text("event_type").notNull(),
    // LOGIN_FAILED | LOGIN_LOCKED | RBAC_DENIED | IDOR_BLOCKED | INVALID_SIGNATURE |
    // NONCE_REPLAY | RATE_LIMITED | INVITE_CREATED | INVITE_ACCEPTED | INVITE_REJECTED |
    // SESSION_REVOKED | PASSWORD_CHANGED | PASSWORD_POLICY_REJECTED
    severity: text("severity").notNull().default("info"), // info | warning | critical
    ipAddress: text("ip_address").notNull().default(""),
    userAgent: text("user_agent").notNull().default(""),
    emailMasked: text("email_masked").notNull().default(""),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("idx_sec_events_org").on(t.organizationId),
    index("idx_sec_events_type").on(t.eventType),
    index("idx_sec_events_created").on(t.createdAt),
  ]
);

// EXIMERA CORE imzalı çağrılarında replay koruması (nonce tek kullanımlık).
export const integrationNonces = pgTable(
  "integration_nonces",
  {
    id: text("id").primaryKey(),
    nonceHash: text("nonce_hash").notNull().unique(),
    systemCode: text("system_code").notNull().default("EXIMERA_CORE"),
    usedAt: timestamp("used_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (t) => [index("idx_integration_nonces_exp").on(t.expiresAt)]
);
