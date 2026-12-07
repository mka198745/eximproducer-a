import "dotenv/config";
import fs from "fs/promises";
import path from "path";
import { db } from "./index";
import {
  aiActionApprovals,
  aiAgents,
  aiAlerts,
  aiKnowledgeDocuments,
  aiRuleExecutions,
  aiRules,
  announcements,
  auditLogs,
  conversations,
  documentVersions,
  factoryAuditCriteria,
  factoryAuditResponses,
  factoryAudits,
  factoryProductionLines,
  integrationEvents,
  loadingPreparations,
  manufacturerContacts,
  manufacturerDocuments,
  manufacturerFactories,
  manufacturerProfiles,
  manufacturerStatusHistory,
  messages,
  migrationHistory,
  nonConformityReports,
  notifications,
  onboardingApplications,
  onboardingSteps,
  orderDocuments,
  orderStatusHistory,
  organizationUsers,
  organizations,
  packagingPlans,
  paymentMilestones,
  performanceCriteria,
  performanceScores,
  permissions,
  productCategories,
  productVersions,
  productionCapacityHistory,
  productionDelays,
  productionUpdates,
  products,
  purchaseOrders,
  qualityInspections,
  quoteVersions,
  rfqs,
  rolePermissions,
  roles,
  sampleRecords,
  storedFiles,
  supplierInvoices,
  supplierQuotes,
  tasks,
  users,
} from "./schema";
import { hashPassword } from "../lib/security/crypto";
import { ALL_PERMISSIONS, ROLE_DEFINITIONS } from "../lib/security/rbac";

function offsetDate(daysFromToday: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

async function createSampleStorageFile(orgId: string, folder: string, fileName: string, content: string) {
  const dir = path.resolve(process.cwd(), "storage", "manufacturer", "organizations", orgId, folder);
  await fs.mkdir(dir, { recursive: true });
  const abs = path.join(dir, fileName);
  const buf = Buffer.from(content, "utf-8");
  await fs.writeFile(abs, buf);
  return {
    storagePath: path.posix.join("storage", "manufacturer", "organizations", orgId, folder, fileName),
    sizeBytes: buf.byteLength,
  };
}

const AUDIT_CRITERIA_25 = [
  [1, "Yasal & Kurumsal", "Yasal firma kayıtları", "Ticaret sicil, vergi levhası, faaliyet belgesi ve imza sirküleri güncelliği."],
  [2, "Tesis & Altyapı", "Fabrika lokasyonu", "Liman/otoyol erişimi, sanayi bölgesi uygunluğu ve sevkiyat giriş-çıkış alanı."],
  [3, "Tesis & Altyapı", "Tesis altyapısı", "Bina güvenliği, zemin düzeni, enerji sürekliliği, havalandırma ve aydınlatma."],
  [4, "Tesis & Altyapı", "Makine parkuru", "Üretim makinelerinin yaşı, bakım kayıtları, kalibrasyon durumu ve yedek parça."],
  [5, "Üretim & Planlama", "Üretim kapasitesi", "Kurulu kapasite raporunun fiili üretim hızı ve vardiya yapısıyla uyumu."],
  [6, "Üretim & Planlama", "Üretim planlama sistemi", "ERP/MRP veya dijital iş emri planlama, darboğaz yönetimi ve çizelgeleme."],
  [7, "Tedarik & İzlenebilirlik", "Hammadde tedarik yönetimi", "Onaylı tedarikçi listesi, alternatif kaynak planı ve giriş kontrol süreci."],
  [8, "Tedarik & İzlenebilirlik", "Hammadde izlenebilirliği", "Lot/parti numarası ile hammaddeden nihai ürüne geriye dönük izlenebilirlik."],
  [9, "Kalite Yönetimi", "Üretim kalite kontrolü", "Hat içi ara kontroller, numune alma sıklığı ve proses parametre kayıtları."],
  [10, "Kalite Yönetimi", "Nihai ürün kalite kontrolü", "Sevkiyat öncesi AQL kontrolü, test ekipmanı doğrulaması ve COA düzenleme."],
  [11, "Kalite Yönetimi", "Kalite yönetim sistemi", "ISO 9001 vb. dokümante QMS, iç tetkik, yönetim gözden geçirme ve CAPA."],
  [12, "İnsan & İSG & Çevre", "Personel yeterliliği", "Operatör eğitim kayıtları, teknik uzman kadro ve yetkinlik matrisi."],
  [13, "İnsan & İSG & Çevre", "İş sağlığı ve güvenliği", "KKD kullanımı, acil çıkışlar, yangın söndürme ve İSG risk değerlendirmesi."],
  [14, "İnsan & İSG & Çevre", "Çevre yönetimi", "Atık ayrıştırma, emisyon izinleri, su/enerji verimliliği ve ISO 14001 uyumu."],
  [15, "Depo & Paketleme", "Depolama koşulları", "Hammadde/mamul ayrımı, nem/sıcaklık kontrolü, FIFO/FEFO ve karantina alanı."],
  [16, "Depo & Paketleme", "Paketleme altyapısı", "İhracat standardı ambalaj, ISPM-15 palet, nem bariyeri ve çemberleme."],
  [17, "Depo & Paketleme", "Etiketleme kontrolü", "Barkod/QR doğruluğu, lot/menşe bilgisi ve EXIMERA koli etiketi uyumu."],
  [18, "İhracat & Teslimat", "İhracat deneyimi", "Benzer pazarlara geçmiş ihracat hacmi ve uluslararası standart bilgisi."],
  [19, "İhracat & Teslimat", "İhracat dokümantasyonu", "Invoice, Packing List, ATR/Menşe, COA ve test raporlarında doğruluk."],
  [20, "İhracat & Teslimat", "Teslimat performansı", "Zamanında sevkiyata hazır etme (OTD) geçmişi ve termin disiplini."],
  [21, "Süreklilik & Güvenilirlik", "Üretim sürekliliği", "Jeneratör, yedek hat, kritik stok ve arıza müdahale süreleri."],
  [22, "Süreklilik & Güvenilirlik", "Kapasite esnekliği", "Ani sipariş artışlarında ek vardiya veya hızlı hat geçiş yeteneği."],
  [23, "Süreklilik & Güvenilirlik", "Finansal ve ticari güvenilirlik", "Vergi/SGK borçsuzluk, finansal sürdürülebilirlik ve ticari itibar."],
  [24, "Süreklilik & Güvenilirlik", "İş sürekliliği", "BCP/afet planı, veri yedekleme, sigorta kapsamı ve tedarik krizi planı."],
  [25, "Süreklilik & Güvenilirlik", "Sözleşmesel yükümlülüklere uyum", "Gizlilik (NDA), EXIMERA kapalı devre tedarik kuralı ve sözleşme uyumu."],
] as const;

async function main() {
  console.log("EXIMERA Manufacturer Portal seed başlatılıyor...");

  // Migration History
  await db
    .insert(migrationHistory)
    .values({
      id: "mig_001",
      version: "1.0.0",
      description: "EXIMERA Manufacturer Portal V1.0 — Bağımsız Üretici Şeması (57 tablo)",
      dialect: "postgresql",
      targetCompat: "sqlite,mysql,postgresql",
    })
    .onConflictDoNothing();

  // Roles & Permissions
  for (const p of ALL_PERMISSIONS) {
    await db
      .insert(permissions)
      .values({ id: `perm_${p.code.replace(/:/g, "_")}`, ...p })
      .onConflictDoNothing();
  }
  for (const r of ROLE_DEFINITIONS) {
    await db
      .insert(roles)
      .values({
        id: `role_${r.code}`,
        code: r.code,
        name: r.name,
        nameTr: r.nameTr,
        description: r.description,
        isSystem: true,
      })
      .onConflictDoNothing();
    for (const perm of r.permissions) {
      await db
        .insert(rolePermissions)
        .values({
          id: `rp_${r.code}_${perm.replace(/:/g, "_")}`,
          roleId: `role_${r.code}`,
          permissionCode: perm,
        })
        .onConflictDoNothing();
    }
  }

  // Product Categories (Section 9.2)
  const categories = [
    ["cat_steel", "demir_celik", "Demir ve Çelik", ["Profil", "Çelik Boru", "Nervürlü Demir", "Rulo Sac"], ["Kalite Sınıfı", "Çap / Kalınlık", "Çekme Dayanımı", "Yüzey Kaplama"]],
    ["cat_wire", "galvanizli_tel", "Galvanizli Tel", ["Sıcak Daldırma", "Elektro Galvaniz", "Dikenli Tel", "Yaylık Tel"], ["Tel Çapı (mm)", "Çinko Kaplama (g/m²)", "Kopma Mukavemeti (N/mm²)", "Kangal Ağırlığı (kg)"]],
    ["cat_polymer", "plastik_polimer", "Plastik ve Polimer", ["HDPE", "LDPE", "PP Granül", "PVC Profil"], ["MFI (g/10dk)", "Yoğunluk (g/cm³)", "Renk", "Katkı"]],
    ["cat_chem", "kimyasallar", "Kimyasallar", ["Endüstriyel", "Su Arıtma", "Çözücüler"], ["Saflık (%)", "CAS No", "pH", "Nem (%)"]],
    ["cat_build", "yapi_malzemeleri", "Yapı Malzemeleri", ["Mermer", "Çimento ve Klinker", "İzolasyon"], ["Ölçü", "Basınç Dayanımı", "Su Emme (%)"]],
    ["cat_agri", "gida_tarim", "Gıda, Kahve & Baharat", ["Kahve", "Kakao", "Baharatlar", "Tıbbi ve Aromatik Bitkiler", "Bitkisel Yağlar"], ["Nem (%)", "Uçucu Yağ (%)", "Kalibre", "Hasat Yılı"]],
    ["cat_carbon", "aktif_karbon", "Aktif Karbon & Kauçuk", ["Aktif Karbon", "Kauçuk ve EPDM"], ["İyot Sayısı", "Mesh Boyutu", "Sertlik (Shore A)"]],
    ["cat_textile", "tekstil_mobilya", "Tekstil & Mobilya", ["Teknik Tekstil", "İplik", "Modüler Mobilya"], ["Gramaj (g/m²)", "Malzeme", "Renk Haslığı"]],
  ] as const;

  for (const [id, code, nameTr, subCategories, specFields] of categories) {
    await db
      .insert(productCategories)
      .values({
        id,
        code,
        nameTr,
        subCategories: [...subCategories],
        specFields: [...specFields],
        isActive: true,
      })
      .onConflictDoNothing();
  }

  // 25 Factory Audit Criteria
  for (const [orderNo, sectionTr, titleTr, descriptionTr] of AUDIT_CRITERIA_25) {
    await db
      .insert(factoryAuditCriteria)
      .values({
        id: `crit_${String(orderNo).padStart(2, "0")}`,
        orderNo,
        sectionTr,
        titleTr,
        descriptionTr,
        weight: 4,
        isActive: true,
      })
      .onConflictDoNothing();
  }

  // 12 Performance Criteria (Section 22 - sums to 100)
  const perfDefs = [
    ["pc_01", "product_quality", "Ürün kalitesi", 15, 1],
    ["pc_02", "price_competitiveness", "Fiyat rekabetçiliği", 15, 2],
    ["pc_03", "production_capacity", "Üretim kapasitesi", 10, 3],
    ["pc_04", "lead_time_performance", "Üretim termin performansı", 10, 4],
    ["pc_05", "certificate_compliance", "Sertifika ve belge uygunluğu", 10, 5],
    ["pc_06", "on_time_delivery", "Zamanında teslimat", 10, 6],
    ["pc_07", "quote_turnaround", "Teklif dönüş hızı", 5, 7],
    ["pc_08", "financial_reliability", "Finansal güvenilirlik", 5, 8],
    ["pc_09", "technical_capability", "Teknik yeterlilik", 5, 9],
    ["pc_10", "document_accuracy", "Evrak doğruluğu", 5, 10],
    ["pc_11", "communication", "İletişim ve koordinasyon", 5, 11],
    ["pc_12", "capa_performance", "Düzeltici faaliyet performansı", 5, 12],
  ] as const;

  for (const [id, code, nameTr, weight, orderNo] of perfDefs) {
    await db.insert(performanceCriteria).values({ id, code, nameTr, weight, orderNo }).onConflictDoNothing();
  }

  // ============================================================================
  // ORGANIZATION 1: ANADOLU ÇELİK & TEL SANAYİ A.Ş. (Onaylı Üretici)
  // ============================================================================
  const org1 = "org_anadolu";
  await db
    .insert(organizations)
    .values({
      id: org1,
      code: "EXM-MFG-0001",
      legalName: "Anadolu Çelik & Tel Sanayi ve Ticaret A.Ş.",
      tradeBrand: "ANADOLU ÇELİK",
      status: "onaylandi",
      isActive: true,
      country: "Türkiye",
      city: "Kocaeli",
    })
    .onConflictDoNothing();

  await db
    .insert(manufacturerProfiles)
    .values({
      id: "prof_anadolu",
      organizationId: org1,
      legalName: "Anadolu Çelik & Tel Sanayi ve Ticaret A.Ş.",
      tradeBrand: "ANADOLU ÇELİK",
      companyType: "Anonim Şirket",
      country: "Türkiye",
      city: "Kocaeli",
      address: "Gebze Organize Sanayi Bölgesi (GOSB), İhsan Dede Cad. No:142, Gebze / Kocaeli",
      website: "https://anadolucelik.com.tr",
      foundedYear: 1998,
      tradeRegistryNo: "KOC-48291-0",
      taxNumber: "0690412835",
      taxOffice: "Gebze İhtisas Vergi Dairesi",
      mainSector: "Demir, Çelik ve Galvanizli Tel",
      subSectors: ["Sıcak Daldırma Galvanizli Tel", "Hassas Çelik Boru", "Yüksek Mukavemetli Profil"],
      exportCountries: ["Almanya", "İtalya", "Hollanda", "Polonya", "BAE", "Suudi Arabistan", "Fas", "Romanya"],
      exportExperienceYears: 21,
      employeeCount: 285,
      factoryCount: 2,
      capacitySummary: "Aylık 4.200 Ton galvanizli tel, çelik boru ve profil üretimi (yıllık 50.400 Ton).",
      annualRevenueBand: "25M - 50M USD (Yalnızca Yönetici/Finans Erişimli)",
      email: "ihracat@anadolucelik.com.tr",
      phone: "+90 262 751 44 00",
      presentationSummary:
        "1998 yılından bu yana GOSB ve Dilovası tesislerinde EN 10244-2, ASTM A641 ve ISO 9001:2015 standartlarında endüstriyel çelik tel, kangal ve dikişsiz/kaynaklı profil üretimi gerçekleştiren entegre ihracat üreticisi.",
    })
    .onConflictDoNothing();

  await db
    .insert(manufacturerContacts)
    .values([
      {
        id: "cnt_a1",
        organizationId: org1,
        fullName: "Ahmet Karahan",
        title: "Yönetim Kurulu Başkanı / Genel Müdür",
        department: "Yönetim",
        email: "sahip@anadolucelik.com.tr",
        phone: "+90 532 410 22 10",
        isPrimary: true,
        isAuthorizedSigner: true,
      },
      {
        id: "cnt_a2",
        organizationId: org1,
        fullName: "Selin Demirtaş",
        title: "İhracat Satış Müdürü",
        department: "Satış",
        email: "satis@anadolucelik.com.tr",
        phone: "+90 533 612 88 04",
        isPrimary: false,
        isAuthorizedSigner: false,
      },
      {
        id: "cnt_a3",
        organizationId: org1,
        fullName: "Murat Yıldırım",
        title: "Üretim Direktörü",
        department: "Üretim",
        email: "uretim@anadolucelik.com.tr",
        phone: "+90 532 805 14 90",
        isPrimary: false,
        isAuthorizedSigner: false,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(manufacturerStatusHistory)
    .values([
      {
        id: "msh_a1",
        organizationId: org1,
        previousStatus: "taslak",
        newStatus: "incelemede",
        reason: "Tüm zorunlu onboarding belgeleri ve ön beyan tamamlandı.",
        changedBy: "Ahmet Karahan",
      },
      {
        id: "msh_a2",
        organizationId: org1,
        previousStatus: "denetim_bekliyor",
        newStatus: "onaylandi",
        reason: "25 kriterli fabrika denetiminde 89.6/100 puan alındı. EXIMERA onaylı üretici ağına dahil edildi.",
        changedBy: "EXIMERA Tedarikçi Onay Komitesi",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(onboardingApplications)
    .values({
      id: "onb_anadolu",
      organizationId: org1,
      applicationNo: "EXM-ONB-2024-0014",
      status: "onaylandi",
      currentStep: 10,
      completionPct: 100,
      reviewerNote: "GOSB ve Dilovası tesisleri denetlendi, A sınıfı onaylı üretici olarak yetkilendirildi.",
      submittedAt: new Date("2024-09-12T10:00:00Z"),
      approvedAt: new Date("2024-09-28T14:30:00Z"),
      approvedBy: "EXIMERA Tedarik Yönetimi",
    })
    .onConflictDoNothing();

  const onbStepTitles = [
    [1, "account", "Hesap oluşturma"],
    [2, "company", "Firma bilgileri"],
    [3, "contacts", "Yetkili kişi bilgileri"],
    [4, "legal_docs", "Yasal belgeler"],
    [5, "factories", "Üretim tesisi bilgileri"],
    [6, "products", "Ürün ve kategori bilgileri"],
    [7, "certificates", "Sertifikalar"],
    [8, "capacity", "Kapasite bilgileri"],
    [9, "audit_self", "Fabrika denetim ön beyanı"],
    [10, "approval", "EXIMERA nihai onayı"],
  ] as const;

  for (const [stepOrder, stepCode, titleTr] of onbStepTitles) {
    await db
      .insert(onboardingSteps)
      .values({
        id: `ost_a_${stepOrder}`,
        organizationId: org1,
        stepOrder,
        stepCode,
        titleTr,
        status: "onaylandi",
        completedAt: new Date("2024-09-28T14:30:00Z"),
        note: "Doğrulandı",
      })
      .onConflictDoNothing();
  }

  // Demo Users for Org 1 (password: Eximera2025!)
  const demoPassHash = hashPassword("Eximera2025!");
  const org1Users = [
    ["usr_a_owner", "sahip@anadolucelik.com.tr", "Ahmet Karahan", "Genel Müdür", "manufacturer_owner"],
    ["usr_a_prod", "uretim@anadolucelik.com.tr", "Murat Yıldırım", "Üretim Müdürü", "production_manager"],
    ["usr_a_qual", "kalite@anadolucelik.com.tr", "Zeynep Aydın", "Kalite Güvence Müdürü", "quality_manager"],
    ["usr_a_fin", "finans@anadolucelik.com.tr", "Canan Öztürk", "Finans Müdürü", "finance_manager"],
    ["usr_a_sales", "satis@anadolucelik.com.tr", "Selin Demirtaş", "İhracat Satış Müdürü", "sales_manager"],
  ] as const;

  for (const [id, email, fullName, title, roleCode] of org1Users) {
    await db
      .insert(users)
      .values({ id, email, passwordHash: demoPassHash, fullName, title, isActive: true })
      .onConflictDoNothing();
    await db
      .insert(organizationUsers)
      .values({
        id: `ou_${id}`,
        organizationId: org1,
        userId: id,
        roleCode,
        isDefault: true,
        isActive: true,
      })
      .onConflictDoNothing();
  }

  // Factories & Lines for Org 1
  await db
    .insert(manufacturerFactories)
    .values([
      {
        id: "fac_a_gosb",
        organizationId: org1,
        code: "TES-KOC-01",
        name: "GOSB Ana Tel & Galvaniz Tesisi",
        country: "Türkiye",
        city: "Kocaeli",
        address: "GOSB İhsan Dede Cad. No:142, Gebze / Kocaeli",
        productionAreaSqm: 18500,
        warehouseAreaSqm: 6200,
        productGroups: ["Galvanizli Tel", "Yaylık Tel", "Bağlama Teli"],
        machinerySummary: "3 adet sürekli sıcak daldırma galvaniz hattı, 14 adet çok kafalı tel çekme makinesi, otomatik kangal sarım ve çemberleme üniteleri.",
        monthlyCapacity: 2600,
        annualCapacity: 31200,
        capacityUnit: "Ton",
        currentUtilizationPct: 84,
        shiftPattern: "3 Vardiya (24 Saat / 6 Gün)",
        workingDaysPerWeek: 6,
        maintenanceStatus: "aktif",
        nextMaintenanceDate: offsetDate(38),
        imageUrl: "/images/factory-kocaeli.png",
      },
      {
        id: "fac_a_dilo",
        organizationId: org1,
        code: "TES-KOC-02",
        name: "Dilovası Profil & Boru Tesisi",
        country: "Türkiye",
        city: "Kocaeli",
        address: "Dilovası İMES OSB, 8. Cad. No:29, Dilovası / Kocaeli",
        productionAreaSqm: 12400,
        warehouseAreaSqm: 4800,
        productGroups: ["Çelik Boru", "Endüstriyel Profil", "Rulo Dilme"],
        machinerySummary: "2 adet yüksek frekanslı kaynaklı boru hattı, 1 adet hassas soğuk çekme profil hattı, hidrostatik test ünitesi.",
        monthlyCapacity: 1600,
        annualCapacity: 19200,
        capacityUnit: "Ton",
        currentUtilizationPct: 68,
        shiftPattern: "2 Vardiya (16 Saat / 6 Gün)",
        workingDaysPerWeek: 6,
        maintenanceStatus: "aktif",
        nextMaintenanceDate: offsetDate(52),
        imageUrl: "/images/hero-factory.png",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(factoryProductionLines)
    .values([
      {
        id: "line_a1",
        organizationId: org1,
        factoryId: "fac_a_gosb",
        lineCode: "GLV-H1",
        name: "Sıcak Daldırma Galvaniz Hattı #1",
        productGroup: "Galvanizli Tel (1.6 - 4.0 mm)",
        machineryList: "32 Telli Tavlama Fırını, Çinko Banyosu, Sarım Ünitesi",
        monthlyCapacity: 1400,
        allocatedCapacity: 1275, // 91% -> Triggers CAPACITY_OVERLOAD_WARNING!
        unit: "Ton",
        shifts: 3,
        status: "calisiyor",
      },
      {
        id: "line_a2",
        organizationId: org1,
        factoryId: "fac_a_gosb",
        lineCode: "GLV-H2",
        name: "Yüksek Çinko Galvaniz Hattı #2",
        productGroup: "Ağır Galvanizli Tel (EN 10244-2 Class A)",
        machineryList: "24 Telli Nitrojen Sıyırma Üniteli Galvaniz Hattı",
        monthlyCapacity: 1200,
        allocatedCapacity: 910,
        unit: "Ton",
        shifts: 3,
        status: "calisiyor",
      },
      {
        id: "line_a3",
        organizationId: org1,
        factoryId: "fac_a_dilo",
        lineCode: "BRU-H1",
        name: "ERW Hassas Boru Hattı #1",
        productGroup: "S235JR / S355J2 Çelik Boru",
        machineryList: "HFW Kaynak Hattı, Eddy Current NDT, CNC Kesim",
        monthlyCapacity: 950,
        allocatedCapacity: 690,
        unit: "Ton",
        shifts: 2,
        status: "calisiyor",
      },
      {
        id: "line_a4",
        organizationId: org1,
        factoryId: "fac_a_dilo",
        lineCode: "PRF-H2",
        name: "Kutu Profil Şekillendirme Hattı #2",
        productGroup: "Galvanizli & Siyah Kutu Profil",
        machineryList: "Roll-forming 18 İstasyon, Otomatik Paketleme",
        monthlyCapacity: 650,
        allocatedCapacity: 395,
        unit: "Ton",
        shifts: 2,
        status: "calisiyor",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(productionCapacityHistory)
    .values({
      id: "caph_a1",
      organizationId: org1,
      factoryId: "fac_a_gosb",
      lineId: "line_a1",
      previousMonthlyCapacity: 1250,
      newMonthlyCapacity: 1400,
      previousAllocated: 1120,
      newAllocated: 1275,
      reason: "3. vardiya ilavesi ve EXM-PO-2025-104218 tahsisi",
      changedBy: "Murat Yıldırım",
    })
    .onConflictDoNothing();

  // Sample Private Stored Files for Org 1
  const f1 = await createSampleStorageFile(
    org1,
    "certificates",
    "ISO-9001-2015-Anadolu-Celik.txt",
    "EXIMERA BELGE KASASI — SERTİFİKA KAYDI\nFirma: Anadolu Çelik & Tel Sanayi A.Ş.\nBelge: ISO 9001:2015 Kalite Yönetim Sistemi\nBelge No: TUV-TR-9001-2024-8821\nKurum: TÜV Rheinland\nBu dosya özel depolama dizininde (public dışı) tutulmaktadır.\n"
  );
  const f2 = await createSampleStorageFile(
    org1,
    "legal",
    "Kapasite-Raporu-2025.txt",
    "TOBB SANAYİ KAPASİTE RAPORU\nFirma: Anadolu Çelik & Tel Sanayi A.Ş.\nYıllık Toplam Kapasite: 50.400 Ton\nBelge No: KSO-2024-11904\n"
  );
  const f3 = await createSampleStorageFile(
    org1,
    "certificates",
    "ISO-14001-Cevre.txt",
    "ISO 14001:2015 ÇEVRE YÖNETİM SİSTEMİ SERTİFİKASI\nFirma: Anadolu Çelik & Tel Sanayi A.Ş.\nBelge No: BV-14001-77412\n"
  );

  await db
    .insert(storedFiles)
    .values([
      {
        id: "file_a_iso9001",
        organizationId: org1,
        folder: "certificates",
        storagePath: f1.storagePath,
        originalName: "ISO-9001-2015-Anadolu-Celik.txt",
        mimeType: "text/plain",
        sizeBytes: f1.sizeBytes,
        uploadedBy: "Zeynep Aydın",
      },
      {
        id: "file_a_kapasite",
        organizationId: org1,
        folder: "legal",
        storagePath: f2.storagePath,
        originalName: "Kapasite-Raporu-2025.txt",
        mimeType: "text/plain",
        sizeBytes: f2.sizeBytes,
        uploadedBy: "Ahmet Karahan",
      },
      {
        id: "file_a_iso14001",
        organizationId: org1,
        folder: "certificates",
        storagePath: f3.storagePath,
        originalName: "ISO-14001-Cevre.txt",
        mimeType: "text/plain",
        sizeBytes: f3.sizeBytes,
        uploadedBy: "Zeynep Aydın",
      },
    ])
    .onConflictDoNothing();

  // Manufacturer Documents & Certificates (including 22d critical, 48d warning, and 1 expired!)
  await db
    .insert(manufacturerDocuments)
    .values([
      {
        id: "doc_a_ticaret",
        organizationId: org1,
        scope: "firma",
        categoryCode: "ticaret_sicil",
        categoryNameTr: "Ticaret Sicil Belgesi",
        title: "Ticaret Sicil Gazetesi & Faaliyet Belgesi",
        documentNo: "KTO-2025-44102",
        issuer: "Kocaeli Ticaret Odası",
        issueDate: offsetDate(-120),
        expiryDate: offsetDate(245),
        status: "onaylandi",
        isMandatory: true,
        currentVersion: 2,
        fileId: "file_a_kapasite",
        verifiedBy: "EXIMERA Uyum Ekibi",
        verifiedAt: new Date(),
      },
      {
        id: "doc_a_kapasite",
        organizationId: org1,
        scope: "firma",
        categoryCode: "kapasite_raporu",
        categoryNameTr: "Kapasite Raporu",
        title: "TOBB Sanayi Kapasite Raporu (GOSB + Dilovası)",
        documentNo: "KSO-2024-11904",
        issuer: "Kocaeli Sanayi Odası",
        issueDate: offsetDate(-680),
        expiryDate: offsetDate(48), // 60-day warning!
        status: "onaylandi",
        isMandatory: true,
        currentVersion: 1,
        fileId: "file_a_kapasite",
        verifiedBy: "EXIMERA Uyum Ekibi",
        verifiedAt: new Date(),
      },
      {
        id: "doc_a_iso9001",
        organizationId: org1,
        scope: "sertifika",
        categoryCode: "iso_sertifika",
        categoryNameTr: "ISO Sertifikaları",
        title: "ISO 9001:2015 Kalite Yönetim Sistemi",
        documentNo: "TUV-TR-9001-2024-8821",
        issuer: "TÜV Rheinland",
        issueDate: offsetDate(-310),
        expiryDate: offsetDate(320),
        status: "onaylandi",
        isMandatory: true,
        mandatoryForProductIds: ["prod_a1", "prod_a2", "prod_a3", "prod_a4"],
        currentVersion: 3,
        fileId: "file_a_iso9001",
        verifiedBy: "EXIMERA Kalite Masası",
        verifiedAt: new Date(),
      },
      {
        id: "doc_a_iso14001",
        organizationId: org1,
        scope: "sertifika",
        categoryCode: "iso_sertifika",
        categoryNameTr: "ISO Sertifikaları",
        title: "ISO 14001:2015 Çevre Yönetim Sistemi",
        documentNo: "BV-14001-77412",
        issuer: "Bureau Veritas",
        issueDate: offsetDate(-345),
        expiryDate: offsetDate(21), // 30-day CRITICAL alert!
        status: "onaylandi",
        isMandatory: true,
        mandatoryForProductIds: ["prod_a1", "prod_a2"],
        currentVersion: 1,
        fileId: "file_a_iso14001",
        renewalRequested: true,
        verificationNote: "Yenileme denetim randevusu bekleniyor.",
      },
      {
        id: "doc_a_ce_pipe",
        organizationId: org1,
        scope: "sertifika",
        categoryCode: "sektorel_sertifika",
        categoryNameTr: "Sektörel Sertifikalar",
        title: "EN 10219-1 CE Yapısal Çelik Boru Uygunluk Belgesi",
        documentNo: "SZU-CE-2023-5509",
        issuer: "SZU Avrupa Onaylı Kuruluş",
        issueDate: offsetDate(-380),
        expiryDate: offsetDate(-6), // EXPIRED! Only suspends linked product prod_a4
        status: "suresi_doldu",
        isMandatory: true,
        mandatoryForProductIds: ["prod_a4"],
        currentVersion: 1,
        verificationNote: "Süre dolumu nedeniyle yalnızca ilgili EN 10219 boru ürünü askıya alındı.",
      },
      {
        id: "doc_a_vergi",
        organizationId: org1,
        scope: "firma",
        categoryCode: "vergi_belgesi",
        categoryNameTr: "Vergi Belgesi",
        title: "2025 Vergi Levhası & Borçsuzluk Yazısı",
        documentNo: "GIB-2025-991042",
        issuer: "Gelir İdaresi Başkanlığı",
        issueDate: offsetDate(-40),
        expiryDate: offsetDate(180),
        status: "onaylandi",
        isMandatory: true,
        currentVersion: 1,
        fileId: "file_a_kapasite",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(documentVersions)
    .values([
      {
        id: "dv_a1",
        organizationId: org1,
        documentId: "doc_a_iso9001",
        versionNo: 2,
        fileName: "ISO-9001-2015-v2-2023.pdf",
        changeNote: "2023 gözetim tetkiki güncellemesi",
        uploadedBy: "Zeynep Aydın",
      },
      {
        id: "dv_a2",
        organizationId: org1,
        documentId: "doc_a_iso9001",
        versionNo: 3,
        fileId: "file_a_iso9001",
        fileName: "ISO-9001-2015-Anadolu-Celik.txt",
        changeNote: "2024 belge yenilemesi",
        uploadedBy: "Zeynep Aydın",
      },
    ])
    .onConflictDoNothing();

  // Products for Org 1
  const org1Products = [
    {
      id: "prod_a1",
      code: "AC-GLV-250A",
      name: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm",
      categoryCode: "galvanizli_tel",
      categoryNameTr: "Galvanizli Tel",
      subCategory: "Sıcak Daldırma",
      description: "Çit, tarım bağlama, gabion ve endüstriyel örgü üretimine uygun yüksek korozyon dirençli sıcak daldırma galvanizli çelik tel.",
      specifications: {
        "Tel Çapı": "2.50 mm (±0.04 mm)",
        "Çinko Kaplama": "240 g/m² (EN 10244-2 Class A)",
        "Kopma Mukavemeti": "420 - 520 N/mm²",
        "Uzama": "Min %12",
        "Kangal Ağırlığı": "500 - 800 kg",
      },
      hsCode: "7217.20",
      gtipCode: "7217.20.30.00.00",
      brand: "ANADOLU ÇELİK",
      model: "HDG-250-CA",
      productionStandard: "EN 10244-2 / EN 10218-2",
      qualityStandard: "ISO 9001:2015 / ISO 14001",
      packagingType: "VCI Nem Bariyerli Streç + Çelik Çemberli Z2 Kangal",
      unit: "Ton",
      moq: 24,
      monthlyCapacity: 1100,
      annualCapacity: 13200,
      leadTimeDays: 18,
      sampleLeadTimeDays: 5,
      imageUrl: "/images/product-steel-wire.png",
      hasTds: true,
      hasCoa: true,
      hasSds: true,
      requiredCertificates: ["ISO 9001:2015", "ISO 14001:2015", "EN 10204 3.1 MTC"],
      status: "aktif",
      currentVersion: 2,
    },
    {
      id: "prod_a2",
      code: "AC-GLV-320H",
      name: "Yüksek Karbonlu Galvanizli Yaylık Tel 3.20 mm",
      categoryCode: "galvanizli_tel",
      categoryNameTr: "Galvanizli Tel",
      subCategory: "Yaylık Tel",
      description: "Üzüm bağı, enerji nakil hatları ve zırhlama uygulamaları için yüksek çekme dayanımlı galvanizli tel.",
      specifications: {
        "Tel Çapı": "3.20 mm (±0.03 mm)",
        "Çinko Kaplama": "265 g/m²",
        "Kopma Mukavemeti": "1250 - 1400 N/mm²",
        "Karbon Oranı": "C62D / %0.60-0.65",
      },
      hsCode: "7217.20",
      gtipCode: "7217.20.90.00.00",
      brand: "ANADOLU ÇELİK",
      model: "HTG-320",
      productionStandard: "ASTM A641 / EN 10244-2",
      qualityStandard: "ISO 9001:2015",
      packagingType: "Ahşap Makara / 1000 kg Rosette Kangal",
      unit: "Ton",
      moq: 20,
      monthlyCapacity: 750,
      annualCapacity: 9000,
      leadTimeDays: 21,
      sampleLeadTimeDays: 6,
      imageUrl: "/images/product-steel-wire.png",
      hasTds: true,
      hasCoa: true,
      hasSds: false,
      requiredCertificates: ["ISO 9001:2015", "EN 10204 3.1 MTC"],
      status: "aktif",
      currentVersion: 1,
    },
    {
      id: "prod_a3",
      code: "AC-PRF-6040",
      name: "S235JR Sıcak Daldırma Galvanizli Kutu Profil 60x40x3 mm",
      categoryCode: "demir_celik",
      categoryNameTr: "Demir ve Çelik",
      subCategory: "Profil",
      description: "Solar konstrüksiyon, çelik yapı ve endüstriyel raf sistemleri için hassas toleranslı kutu profil.",
      specifications: {
        "Kesit": "60 × 40 mm",
        "Et Kalınlığı": "3.00 mm",
        "Boy": "6.000 mm (özel boy 12.000 mm)",
        "Çelik Kalitesi": "S235JR / S355J2H",
      },
      hsCode: "7306.61",
      gtipCode: "7306.61.92.00.00",
      brand: "ANADOLU ÇELİK",
      model: "RHS-6040-3",
      productionStandard: "EN 10219-1 / EN 10219-2",
      qualityStandard: "ISO 9001:2015",
      packagingType: "Altıgen Çemberli Bağ (1.8 Ton / Bağ)",
      unit: "Ton",
      moq: 25,
      monthlyCapacity: 650,
      annualCapacity: 7800,
      leadTimeDays: 24,
      sampleLeadTimeDays: 7,
      imageUrl: "/images/product-steel-rebar.png",
      hasTds: true,
      hasCoa: true,
      hasSds: false,
      requiredCertificates: ["ISO 9001:2015", "EN 10204 3.1 MTC"],
      status: "aktif",
      currentVersion: 1,
    },
    {
      id: "prod_a4",
      code: "AC-BRU-114",
      name: "EN 10219 Yapısal ERW Çelik Boru Ø114.3 x 4.0 mm",
      categoryCode: "demir_celik",
      categoryNameTr: "Demir ve Çelik",
      subCategory: "Çelik Boru",
      description: "Altyapı ve yapısal çelik projeleri için yüksek frekanslı kaynaklı çelik boru. (CE sertifika yenileme sürecinde).",
      specifications: {
        "Dış Çap": "114.3 mm (4 inç)",
        "Et Kalınlığı": "4.00 mm",
        "Boy": "6.000 mm",
        "Test": "Eddy Current + Hidrostatik 50 bar",
      },
      hsCode: "7306.30",
      gtipCode: "7306.30.77.00.00",
      brand: "ANADOLU ÇELİK",
      model: "ERW-114-4",
      productionStandard: "EN 10219-1",
      qualityStandard: "ISO 9001:2015 / CE",
      packagingType: "İhracat Bağ, Plastik Uç Tapalı",
      unit: "Ton",
      moq: 28,
      monthlyCapacity: 950,
      annualCapacity: 11400,
      leadTimeDays: 25,
      sampleLeadTimeDays: 8,
      imageUrl: "/images/product-steel-rebar.png",
      hasTds: true,
      hasCoa: true,
      hasSds: false,
      requiredCertificates: ["ISO 9001:2015", "EN 10219-1 CE"],
      status: "sertifika_askida", // Only this product suspended due to expired EN 10219 CE doc!
      currentVersion: 1,
    },
  ];

  for (const p of org1Products) {
    const cleanSpecs: Record<string, string> = {};
    for (const [k, v] of Object.entries(p.specifications)) {
      if (typeof v === "string") cleanSpecs[k] = v;
    }
    await db
      .insert(products)
      .values({ ...p, specifications: cleanSpecs, organizationId: org1, originCountry: "Türkiye" })
      .onConflictDoNothing();
    await db
      .insert(productVersions)
      .values({
        id: `pv_${p.id}_v1`,
        organizationId: org1,
        productId: p.id,
        versionNo: 1,
        snapshot: { name: p.name, hsCode: p.hsCode, specifications: p.specifications, moq: p.moq },
        changeSummary: "İlk onaylı katalog versiyonu",
        createdBy: "Selin Demirtaş",
      })
      .onConflictDoNothing();
  }
  await db
    .insert(productVersions)
    .values({
      id: "pv_prod_a1_v2",
      organizationId: org1,
      productId: "prod_a1",
      versionNo: 2,
      snapshot: {
        name: org1Products[0].name,
        hsCode: "7217.20",
        specifications: org1Products[0].specifications,
        moq: 24,
      },
      changeSummary: "Çinko kaplama alt limiti 230 g/m²'den 240 g/m²'ye güncellendi.",
      createdBy: "Zeynep Aydın",
    })
    .onConflictDoNothing();

  // 25-Criteria Factory Audit for Org 1
  await db
    .insert(factoryAudits)
    .values({
      id: "aud_a_01",
      organizationId: org1,
      factoryId: "fac_a_gosb",
      auditNo: "EXM-AUD-2025-0042",
      auditType: "periyodik",
      status: "capa_bekliyor",
      auditDate: offsetDate(-25),
      auditorName: "Dr. Kemal Arslan (EXIMERA Baş Denetçi)",
      selfScore100: 91.2,
      auditorScore100: 88.8,
      summaryNote: "Üretim disiplini, galvaniz proses kontrolü ve izlenebilirlik yüksek. Kriter 14 (atık etiketleme) ve Kriter 17 (QR etiket yerleşimi) için 2 minör CAPA açıldı.",
    })
    .onConflictDoNothing();

  const selfScores = [5, 5, 4, 4, 5, 4, 5, 5, 5, 5, 5, 4, 4, 4, 5, 5, 4, 5, 5, 4, 4, 4, 5, 4, 5];
  const audScores = [5, 5, 4, 4, 5, 4, 4, 5, 5, 5, 5, 4, 4, 3, 5, 5, 3, 5, 5, 4, 4, 4, 5, 4, 5];

  for (let i = 0; i < 25; i++) {
    const num = i + 1;
    const isMinor14 = num === 14;
    const isMinor17 = num === 17;
    await db
      .insert(factoryAuditResponses)
      .values({
        id: `ar_a_${String(num).padStart(2, "0")}`,
        organizationId: org1,
        auditId: "aud_a_01",
        criterionId: `crit_${String(num).padStart(2, "0")}`,
        orderNo: num,
        selfDeclaration: "Standart prosedürler dokümante edilmiş ve vardiya kayıtlarıyla izlenmektedir.",
        selfScore: selfScores[i],
        evidenceRef: num === 1 ? "KTO-2025-44102" : num === 11 ? "TUV-TR-9001-2024-8821" : `KANIT-${num}.pdf`,
        auditorScore: audScores[i],
        auditorComment: isMinor14
          ? "Kimyasal atık geçici depolama alanında 2 varilde tehlike piktogramı solmuş."
          : isMinor17
            ? "Bazı kangallarda EXIMERA QR etiketi streç film altında kaldığı için barkod okuyucu gecikmeli okuyor."
            : "Yerinde doğrulama tamamlandı, şartlara uygun.",
        nonConformity: isMinor14
          ? "Minör: Atık varil etiketleme yenileme gereksinimi"
          : isMinor17
            ? "Minör: Koli/kangal dış yüzey etiket konumlandırması"
            : "",
        correctiveAction: isMinor14
          ? "UV dayanımlı tehlike etiketleri basılarak tüm varillere uygulanacak."
          : isMinor17
            ? "Etiketler streç film dışına su geçirmez termal şerit ile yapıştırılacak."
            : "",
        capaStatus: isMinor14 || isMinor17 ? "acik" : "yok",
      })
      .onConflictDoNothing();
  }

  // RFQs (Strictly assigned by EXIMERA — ZERO buyer identity!)
  await db
    .insert(rfqs)
    .values([
      {
        id: "rfq_a1",
        organizationId: org1,
        rfqCode: "EXM-RFQ-2025-0412",
        externalCoreRef: "CORE-REQ-88210",
        productName: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm (Class A)",
        categoryNameTr: "Galvanizli Tel",
        technicalSpec: "EN 10244-2 Class A, min 240 g/m² çinko kaplama, çekme dayanımı 420-520 N/mm², 500 kg Z2 kangal, tolerans ±0.04 mm.",
        hsCode: "7217.20",
        quantity: 240,
        unit: "Ton",
        destinationCountry: "Almanya",
        destinationPort: "Hamburg Limanı",
        requestedIncoterm: "FOB",
        targetDeliveryDate: offsetDate(42),
        packagingRequirement: "VCI koruyucu film + çelik çember + ISPM-15 palet, EXIMERA barkodlu dış etiket.",
        qualityRequirement: "Sevkiyat öncesi AQL 1.5 iç kalite raporu + EN 10204 3.1 MTC.",
        certificateRequirements: ["ISO 9001:2015", "EN 10204 3.1", "ATR / Menşe"],
        quoteDeadline: offsetDate(3), // Triggers QUOTE_DEADLINE_SOON!
        attachmentNotes: "EXM-SPEC-7217-v3.pdf teknik çizim ve kangal sarım şeması ekli.",
        status: "bekliyor",
      },
      {
        id: "rfq_a2",
        organizationId: org1,
        rfqCode: "EXM-RFQ-2025-0418",
        externalCoreRef: "CORE-REQ-88304",
        productName: "Galvanizli Kutu Profil 60x40x3 mm (Solar Proje)",
        categoryNameTr: "Demir ve Çelik",
        technicalSpec: "S355J2H kalite, boy 6.000 mm, sıcak daldırma galvaniz min 275 g/m², çapak alınmış iç kaynak dikişi.",
        hsCode: "7306.61",
        quantity: 180,
        unit: "Ton",
        destinationCountry: "İtalya",
        destinationPort: "Trieste Limanı",
        requestedIncoterm: "FCA",
        targetDeliveryDate: offsetDate(55),
        packagingRequirement: "Altıgen bağ, maksimum 2.0 Ton/bağ, koruyucu plastik köşebent.",
        qualityRequirement: "Hidrostatik / NDT testi, çinko kalınlık ölçüm tablosu.",
        certificateRequirements: ["ISO 9001:2015", "EN 10204 3.1"],
        quoteDeadline: offsetDate(9),
        status: "bekliyor",
      },
      {
        id: "rfq_a3",
        organizationId: org1,
        rfqCode: "EXM-RFQ-2025-0396",
        externalCoreRef: "CORE-REQ-87901",
        productName: "Yüksek Karbonlu Galvanizli Yaylık Tel 3.20 mm",
        categoryNameTr: "Galvanizli Tel",
        technicalSpec: "ASTM A641 Class 3, 1250-1400 N/mm², min 265 g/m² çinko, 1000 kg rosette kangal.",
        hsCode: "7217.20",
        quantity: 120,
        unit: "Ton",
        destinationCountry: "Birleşik Arap Emirlikleri",
        destinationPort: "Jebel Ali Limanı",
        requestedIncoterm: "FOB",
        targetDeliveryDate: offsetDate(36),
        packagingRequirement: "Neme dayanıklı çift kat PP dokuma + silika jel paketleri.",
        qualityRequirement: "Çekme testi ve sargı bükme testi raporu.",
        certificateRequirements: ["ISO 9001:2015", "Menşe Şahadetnamesi", "COA"],
        quoteDeadline: offsetDate(4),
        status: "revizyon_istendi",
      },
      {
        id: "rfq_a4",
        organizationId: org1,
        rfqCode: "EXM-RFQ-2025-0350",
        externalCoreRef: "CORE-REQ-87112",
        productName: "Sıcak Daldırma Galvanizli Tel 2.00 mm",
        categoryNameTr: "Galvanizli Tel",
        technicalSpec: "EN 10244-2, min 215 g/m² çinko, 500 kg kangal.",
        hsCode: "7217.20",
        quantity: 160,
        unit: "Ton",
        destinationCountry: "Hollanda",
        destinationPort: "Rotterdam Limanı",
        requestedIncoterm: "FOB",
        targetDeliveryDate: offsetDate(15),
        packagingRequirement: "ISPM-15 ahşap palet, VCI ambalaj.",
        qualityRequirement: "EN 10204 3.1 MTC.",
        certificateRequirements: ["ISO 9001:2015", "ATR"],
        quoteDeadline: offsetDate(-20),
        status: "kabul_edildi",
      },
    ])
    .onConflictDoNothing();

  // Supplier Quotes & Versions
  await db
    .insert(supplierQuotes)
    .values([
      {
        id: "qt_a1",
        organizationId: org1,
        rfqId: "rfq_a3",
        rfqCode: "EXM-RFQ-2025-0396",
        quoteNo: "QT-2025-0108",
        currentVersion: 2,
        currency: "USD",
        unitPrice: 1095,
        exwPrice: 1055,
        fcaPrice: 1075,
        fobPrice: 1095,
        totalAmount: 131400,
        moq: 24,
        leadTimeDays: 22,
        sampleCost: 350,
        packagingCost: 2400,
        paymentTerms: "%30 Sipariş Onayı, %50 AQL Kalite Onayı, %20 Yükleme",
        validUntil: offsetDate(14),
        technicalExceptions: "Rosette kangal ağırlığı 950 ±50 kg toleransındadır.",
        notes: "Ambarlı/Evyap FOB yükleme dahildir.",
        eximeraFeedback: "FOB fiyatın 1.060 USD/Ton bandına revize edilmesi ve terminin 18 güne çekilmesi rica edilir.",
        status: "revizyon_istendi",
        submittedBy: "Selin Demirtaş",
      },
      {
        id: "qt_a2",
        organizationId: org1,
        rfqId: "rfq_a4",
        rfqCode: "EXM-RFQ-2025-0350",
        quoteNo: "QT-2025-0094",
        currentVersion: 1,
        currency: "USD",
        unitPrice: 940,
        exwPrice: 905,
        fcaPrice: 920,
        fobPrice: 940,
        totalAmount: 150400,
        moq: 24,
        leadTimeDays: 18,
        sampleCost: 0,
        packagingCost: 1920,
        paymentTerms: "%30 Sipariş Onayı, %50 AQL Kalite Onayı, %20 Yükleme ve Evrak Teslimi",
        validUntil: offsetDate(20),
        notes: "EXM-PO-2025-104218 siparişine dönüştürüldü.",
        status: "kabul_edildi",
        submittedBy: "Selin Demirtaş",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(quoteVersions)
    .values([
      {
        id: "qv_a1_1",
        organizationId: org1,
        quoteId: "qt_a1",
        versionNo: 1,
        unitPrice: 1125,
        exwPrice: 1085,
        fcaPrice: 1105,
        fobPrice: 1125,
        totalAmount: 135000,
        leadTimeDays: 25,
        paymentTerms: "%30 Avans, %70 Yükleme Öncesi",
        validUntil: offsetDate(10),
        changeReason: "İlk teklif",
        createdBy: "Selin Demirtaş",
      },
      {
        id: "qv_a1_2",
        organizationId: org1,
        quoteId: "qt_a1",
        versionNo: 2,
        unitPrice: 1095,
        exwPrice: 1055,
        fcaPrice: 1075,
        fobPrice: 1095,
        totalAmount: 131400,
        leadTimeDays: 22,
        paymentTerms: "%30 Sipariş Onayı, %50 AQL Kalite Onayı, %20 Yükleme",
        validUntil: offsetDate(14),
        changeReason: "EXIMERA ilk değerlendirme sonrası birim fiyat ve ödeme koşulu iyileştirmesi",
        createdBy: "Selin Demirtaş",
      },
    ])
    .onConflictDoNothing();

  // Purchase Orders (EXM-PO-2025-XXXXXX — ZERO buyer identity / ZERO EXIMERA sales price!)
  await db
    .insert(purchaseOrders)
    .values([
      {
        id: "po_a1",
        organizationId: org1,
        poNumber: "EXM-PO-2025-104218",
        externalCoreOrderId: "CORE-ORD-55012",
        rfqId: "rfq_a4",
        productId: "prod_a1",
        productVersionNo: 2,
        productCode: "AC-GLV-250A",
        productName: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm",
        lockedTechnicalSpec: "EN 10244-2 Class A, min 240 g/m² çinko, 420-520 N/mm², 500 kg Z2 kangal (Kilitli v2 Spesifikasyon).",
        quantity: 160,
        unit: "Ton",
        unitPurchasePrice: 940,
        totalContractAmount: 150400,
        currency: "USD",
        incoterm: "FOB",
        paymentTerms: "%30 Sipariş Onayı, %50 AQL Kalite Raporu Onayı, %20 Yükleme & Evrak",
        productionStartDate: offsetDate(-18),
        productionEndDate: offsetDate(6),
        confirmedDeliveryDate: offsetDate(11),
        packagingConditions: "VCI film + çelik çember + ISPM-15 palet, EXIMERA QR koli etiketi zorunlu.",
        qualityRequirements: "İç AQL 1.5 kontrol + EN 10204 3.1 MTC sertifikası.",
        destinationCountry: "Hollanda",
        destinationPort: "Rotterdam Limanı",
        manufacturerResponsibilities: "Üretim, iç kalite kontrol, ihracat ambalajı, EXIMERA etiketleme, fabrika yükleme hazırlığı ve ihracat evrakları.",
        sampleRequired: true,
        sampleApproved: true,
        status: "uretimde",
        progressPct: 75,
        currentStage: "%75 üretim",
        factoryId: "fac_a_gosb",
        lineId: "line_a1",
      },
      {
        id: "po_a2",
        organizationId: org1,
        poNumber: "EXM-PO-2025-104195",
        externalCoreOrderId: "CORE-ORD-54890",
        productId: "prod_a2",
        productVersionNo: 1,
        productCode: "AC-GLV-320H",
        productName: "Yüksek Karbonlu Galvanizli Yaylık Tel 3.20 mm",
        lockedTechnicalSpec: "ASTM A641 Class 3, 1250-1400 N/mm², min 265 g/m² çinko, 1000 kg rosette kangal.",
        quantity: 95,
        unit: "Ton",
        unitPurchasePrice: 1080,
        totalContractAmount: 102600,
        currency: "USD",
        incoterm: "FOB",
        paymentTerms: "%30 Sipariş Onayı, %40 Üretim %100, %30 Yükleme & Evrak",
        productionStartDate: offsetDate(-28),
        productionEndDate: offsetDate(-3), // OVERDUE -> triggers PRODUCTION_DELAY_WARNING!
        confirmedDeliveryDate: offsetDate(4),
        packagingConditions: "Çift kat PP dokuma + silika jel + EXIMERA dış etiket.",
        qualityRequirements: "Kopma dayanımı ve sargı bükme laboratuvar raporu.",
        destinationCountry: "Almanya",
        destinationPort: "Hamburg Limanı",
        manufacturerResponsibilities: "Üretim, iç kalite kontrol, paketleme ve yükleme hazırlığı.",
        sampleRequired: true,
        sampleApproved: true,
        status: "gecikmede",
        progressPct: 62,
        currentStage: "%50 üretim",
        factoryId: "fac_a_gosb",
        lineId: "line_a2",
      },
      {
        id: "po_a3",
        organizationId: org1,
        poNumber: "EXM-PO-2025-104244",
        externalCoreOrderId: "CORE-ORD-55209",
        productId: "prod_a3",
        productVersionNo: 1,
        productCode: "AC-PRF-6040",
        productName: "S235JR Galvanizli Kutu Profil 60x40x3 mm",
        lockedTechnicalSpec: "EN 10219-1, S235JR, 60×40×3.0 mm, boy 6.000 mm, min 275 g/m² galvaniz.",
        quantity: 140,
        unit: "Ton",
        unitPurchasePrice: 860,
        totalContractAmount: 120400,
        currency: "USD",
        incoterm: "FCA",
        paymentTerms: "%20 Sipariş Onayı, %60 AQL Kalite Onayı, %20 Yükleme",
        productionStartDate: offsetDate(5),
        productionEndDate: offsetDate(29),
        confirmedDeliveryDate: offsetDate(34),
        packagingConditions: "Altıgen çemberli bağ (1.8 Ton/bağ), plastik uç koruyucu.",
        qualityRequirements: "Numune teknik onayı olmadan seri üretime geçilemez.",
        destinationCountry: "Polonya",
        destinationPort: "Gdansk Limanı",
        manufacturerResponsibilities: "Numune üretimi ve gönderimi, onay sonrası seri üretim ve paketleme.",
        sampleRequired: true,
        sampleApproved: false, // BLOCKED until sample approved!
        status: "numune_surecinde",
        progressPct: 12,
        currentStage: "Hammadde tedariki",
        factoryId: "fac_a_dilo",
        lineId: "line_a4",
      },
      {
        id: "po_a4",
        organizationId: org1,
        poNumber: "EXM-PO-2025-104160",
        externalCoreOrderId: "CORE-ORD-54401",
        productId: "prod_a1",
        productVersionNo: 1,
        productCode: "AC-GLV-250A",
        productName: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm",
        lockedTechnicalSpec: "EN 10244-2 Class A, min 230 g/m² çinko (v1 kilitli spesifikasyon — yeni v2 değişikliği bu siparişi etkilemez).",
        quantity: 110,
        unit: "Ton",
        unitPurchasePrice: 925,
        totalContractAmount: 101750,
        currency: "USD",
        incoterm: "FOB",
        paymentTerms: "%30 Sipariş Onayı, %50 AQL Kalite Onayı, %20 Yükleme",
        productionStartDate: offsetDate(-34),
        productionEndDate: offsetDate(-5),
        confirmedDeliveryDate: offsetDate(3),
        packagingConditions: "ISPM-15 palet, EXIMERA QR etiket onaylı.",
        qualityRequirements: "AQL 1.5 nihai kontrol onaylandı.",
        destinationCountry: "Romanya",
        destinationPort: "Köstence Limanı",
        manufacturerResponsibilities: "Paketleme, etiketleme ve fabrika yükleme hazırlığı.",
        sampleRequired: true,
        sampleApproved: true,
        status: "paketlemede",
        progressPct: 96,
        currentStage: "Paketleme",
        factoryId: "fac_a_gosb",
        lineId: "line_a1",
      },
      {
        id: "po_a5",
        organizationId: org1,
        poNumber: "EXM-PO-2025-104088",
        externalCoreOrderId: "CORE-ORD-53915",
        productId: "prod_a3",
        productVersionNo: 1,
        productCode: "AC-PRF-6040",
        productName: "S235JR Galvanizli Kutu Profil 60x40x3 mm",
        lockedTechnicalSpec: "EN 10219-1, S235JR, 60×40×3.0 mm, boy 6.000 mm.",
        quantity: 80,
        unit: "Ton",
        unitPurchasePrice: 845,
        totalContractAmount: 67600,
        currency: "USD",
        incoterm: "EXW",
        paymentTerms: "%30 Sipariş Onayı, %70 Teslim & Evrak",
        productionStartDate: offsetDate(-62),
        productionEndDate: offsetDate(-35),
        confirmedDeliveryDate: offsetDate(-30),
        packagingConditions: "Altıgen çemberli bağ.",
        qualityRequirements: "EN 10204 3.1 MTC teslim edildi.",
        destinationCountry: "İtalya",
        destinationPort: "Trieste Limanı",
        manufacturerResponsibilities: "Tamamlandı ve EXIMERA'ya teslim edildi.",
        sampleRequired: true,
        sampleApproved: true,
        status: "tamamlandi",
        progressPct: 100,
        currentStage: "Denetime hazır",
        factoryId: "fac_a_dilo",
        lineId: "line_a4",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(orderStatusHistory)
    .values([
      {
        id: "osh_1",
        organizationId: org1,
        orderId: "po_a1",
        action: "SİPARİŞ_ATANDI",
        previousStatus: null,
        newStatus: "onay_bekliyor",
        note: "EXIMERA CORE üzerinden güvenli API ile atandı (alıcı alanları filtrelendi).",
        actorName: "EXIMERA CORE API",
      },
      {
        id: "osh_2",
        organizationId: org1,
        orderId: "po_a1",
        action: "SİPARİŞ_ONAYLANDI",
        previousStatus: "onay_bekliyor",
        newStatus: "onaylandi",
        note: "Termin ve ticari koşullar teyit edildi, GLV-H1 hattına planlandı.",
        actorName: "Ahmet Karahan",
      },
      {
        id: "osh_3",
        organizationId: org1,
        orderId: "po_a1",
        action: "ÜRETİM_GÜNCELLEME",
        previousStatus: "numune_surecinde",
        newStatus: "uretimde",
        note: "Numune onaylandı, 120/160 Ton (%75) üretim tamamlandı.",
        actorName: "Murat Yıldırım",
      },
    ])
    .onConflictDoNothing();

  // Samples
  await db
    .insert(sampleRecords)
    .values([
      {
        id: "smp_a1",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        sampleCode: "SMP-2025-081",
        productName: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm",
        productVersionNo: 2,
        sampleVersionNo: 1,
        plannedReadyDate: offsetDate(-22),
        sentDate: offsetDate(-21),
        courierName: "DHL Express",
        trackingNo: "DHL-8924103382",
        technicalSpecs: "Çap: 2.51 mm, Çinko: 248 g/m², Kopma: 465 N/mm²",
        testResults: "EN 10244-2 Class A şartlarını tam karşılamaktadır (PASS).",
        status: "onaylandi",
        approvedAt: new Date(Date.now() - 18 * 86400000),
        approvedBy: "EXIMERA Teknik Onay Ekibi",
      },
      {
        id: "smp_a2",
        organizationId: org1,
        orderId: "po_a3",
        poNumber: "EXM-PO-2025-104244",
        sampleCode: "SMP-2025-094",
        productName: "S235JR Galvanizli Kutu Profil 60x40x3 mm",
        productVersionNo: 1,
        sampleVersionNo: 2,
        plannedReadyDate: offsetDate(2),
        courierName: "UPS",
        trackingNo: "",
        technicalSpecs: "60.1×40.0×3.02 mm, iç kaynak çapağı taşlanmış v2 numune.",
        testResults: "Çinko kalınlık ölçümü ortalama 282 g/m².",
        status: "revizyon_istendi",
        revisionNote: "v1 numunede köşe kaynak dikişinde 0.3 mm çapak tespit edildi; v2 taşlanmış numune bekleniyor.",
      },
      {
        id: "smp_a3",
        organizationId: org1,
        orderId: "po_a2",
        poNumber: "EXM-PO-2025-104195",
        sampleCode: "SMP-2025-076",
        productName: "Yüksek Karbonlu Galvanizli Yaylık Tel 3.20 mm",
        productVersionNo: 1,
        sampleVersionNo: 1,
        plannedReadyDate: offsetDate(-32),
        sentDate: offsetDate(-31),
        courierName: "FedEx",
        trackingNo: "FDX-5501928471",
        technicalSpecs: "Çap: 3.19 mm, Çinko: 271 g/m², Kopma: 1320 N/mm²",
        testResults: "ASTM A641 Class 3 uygun (PASS).",
        status: "onaylandi",
        approvedAt: new Date(Date.now() - 28 * 86400000),
        approvedBy: "EXIMERA Teknik Onay Ekibi",
      },
    ])
    .onConflictDoNothing();

  // Production Updates & Delays
  await db
    .insert(productionUpdates)
    .values([
      {
        id: "pu_a1",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        stageCode: "uretim_50",
        stageNameTr: "%50 üretim",
        stageOrder: 7,
        plannedStart: offsetDate(-12),
        actualStart: offsetDate(-12),
        plannedEnd: offsetDate(-5),
        actualEnd: offsetDate(-5),
        completionPct: 50,
        producedQty: 80,
        remainingQty: 80,
        unit: "Ton",
        note: "İlk 160 kangal (80 Ton) sıcak daldırma galvaniz prosesinden geçti.",
        updatedBy: "Murat Yıldırım",
      },
      {
        id: "pu_a2",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        stageCode: "uretim_75",
        stageNameTr: "%75 üretim",
        stageOrder: 8,
        plannedStart: offsetDate(-4),
        actualStart: offsetDate(-4),
        plannedEnd: offsetDate(2),
        completionPct: 75,
        producedQty: 120,
        remainingQty: 40,
        unit: "Ton",
        note: "120 Ton tamamlandı, kalan 40 Ton GLV-H1 hattında devam ediyor.",
        updatedBy: "Murat Yıldırım",
      },
      {
        id: "pu_a3",
        organizationId: org1,
        orderId: "po_a2",
        poNumber: "EXM-PO-2025-104195",
        stageCode: "uretim_50",
        stageNameTr: "%50 üretim",
        stageOrder: 7,
        plannedStart: offsetDate(-14),
        actualStart: offsetDate(-10),
        plannedEnd: offsetDate(-3),
        completionPct: 62,
        producedQty: 59,
        remainingQty: 36,
        unit: "Ton",
        note: "C62D filmaşin hammadde partisi liman teslimindeki 4 günlük gecikme nedeniyle termin saptı.",
        delayReason: "Hammadde tedarik gecikmesi",
        updatedBy: "Murat Yıldırım",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(productionDelays)
    .values({
      id: "pd_a1",
      organizationId: org1,
      orderId: "po_a2",
      poNumber: "EXM-PO-2025-104195",
      originalEndDate: offsetDate(-3),
      estimatedNewEndDate: offsetDate(5),
      delayDays: 8,
      reasonCategory: "hammadde",
      reasonDetail: "C62D yüksek karbonlu filmaşin giriş kontrolünde 1 parti reddedildi; yedek parti ikmali ve tavlama planlandı.",
      affectedOrders: "EXM-PO-2025-104195",
      alternativePlan: "Hafta sonu Pazar ek vardiyası açılarak kalan 36 Ton GLV-H2 hattında 5 gün içinde tamamlanacaktır.",
      notifiedEximera: true,
      status: "acik",
      reportedBy: "Murat Yıldırım",
    })
    .onConflictDoNothing();

  // Quality Inspections & NCRs
  await db
    .insert(qualityInspections)
    .values([
      {
        id: "qc_a1",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        inspectionNo: "IQC-2025-0312",
        inspectionType: "hammadde_giris",
        inspectionDate: offsetDate(-17),
        inspectorName: "Zeynep Aydın",
        productName: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm",
        lotNumber: "LOT-2025-A410",
        checkedQty: 165,
        acceptedQty: 165,
        rejectedQty: 0,
        unit: "Ton",
        criteriaSummary: "SAE 1008 filmaşin kimyasal analiz, yüzey oksit ve çap kontrolü",
        testResults: "C: %0.07, Mn: %0.38, çap: 5.50 ±0.05 mm — UYGUN",
        result: "kabul",
      },
      {
        id: "qc_a2",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        inspectionNo: "IPQC-2025-0349",
        inspectionType: "uretim_ici",
        inspectionDate: offsetDate(-2),
        inspectorName: "Emre Kılıç",
        productName: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm",
        lotNumber: "LOT-2025-A412",
        checkedQty: 120,
        acceptedQty: 118.5,
        rejectedQty: 1.5,
        unit: "Ton",
        criteriaSummary: "EN 10244-2 çinko kaplama ağırlığı, çekme ve sargı yapışma testi",
        testResults: "Ortalama 247 g/m² çinko, 468 N/mm². 3 kangalda (1.5 Ton) kaplama pürüzü nedeniyle ayırma yapıldı.",
        result: "sartli_kabul",
      },
      {
        id: "qc_a3",
        organizationId: org1,
        orderId: "po_a4",
        poNumber: "EXM-PO-2025-104160",
        inspectionNo: "FQC-2025-0361",
        inspectionType: "nihai_urun",
        inspectionDate: offsetDate(-4),
        inspectorName: "Zeynep Aydın",
        productName: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm",
        lotNumber: "LOT-2025-A388",
        checkedQty: 110,
        acceptedQty: 110,
        rejectedQty: 0,
        unit: "Ton",
        criteriaSummary: "AQL 1.5 nihai boyut, yüzey, çinko ve ağırlık kontrolü",
        testResults: "Tüm kangallar EN 10244-2 Class A kriterini geçti.",
        result: "kabul",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(nonConformityReports)
    .values([
      {
        id: "ncr_a1",
        organizationId: org1,
        orderId: "po_a2",
        poNumber: "EXM-PO-2025-104195",
        ncrNumber: "NCR-2025-0019",
        productName: "Yüksek Karbonlu Galvanizli Yaylık Tel 3.20 mm",
        lotNumber: "LOT-2025-B104",
        severity: "yuksek",
        defectCategory: "Kaplama Kalınlığı Sapması",
        description: "Nitrojen sıyırma nozul tıkanıklığı nedeniyle 2 kangalda çinko kaplama 242 g/m² ölçüldü (min şart 265 g/m²).",
        rootCause: "Nozul temizlik periyodunun 48 saat yerine 64 saate uzaması.",
        correctiveAction: "2 kangal karantinaya alındı ve yeniden galvaniz/ikame üretim başlatıldı. Nozullar yenilendi.",
        preventiveAction: "SCADA sistemine 40 saatte bir zorunlu nozul bakım alarmı tanımlandı.",
        ownerName: "Zeynep Aydın",
        dueDate: offsetDate(4),
        status: "aksiyonda",
      },
      {
        id: "ncr_a2",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        ncrNumber: "NCR-2025-0021",
        productName: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm",
        lotNumber: "LOT-2025-A412",
        severity: "orta",
        defectCategory: "Kaplama Kalınlığı Sapması",
        description: "3 kangalda (1.5 Ton) yüzeyde çinko damlası / lokal pürüz tespit edildi.",
        rootCause: "Çinko banyosu sıcaklığında vardiya değişimi sırasında +7°C dalgalanma.",
        correctiveAction: "Etkilenen 3 kangal ayrıldı, yerine stoktan onaylı 3 kangal ikame edildi.",
        preventiveAction: "Termokupl kalibrasyonu ve ±2°C otomatik PID alarmı.",
        ownerName: "Emre Kılıç",
        dueDate: offsetDate(8),
        status: "dogrulama_bekliyor",
      },
    ])
    .onConflictDoNothing();

  // Packaging Plans & Loading Preparations
  await db
    .insert(packagingPlans)
    .values([
      {
        id: "pkg_a1",
        organizationId: org1,
        orderId: "po_a4",
        poNumber: "EXM-PO-2025-104160",
        productCode: "AC-GLV-250A",
        productName: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm",
        originCountry: "Türkiye",
        packagingType: "VCI Streç + ISPM-15 Ahşap Palet (2 Kangal/Palet)",
        cartonCount: 220,
        palletCount: 110,
        qtyPerCarton: 500,
        unit: "Kg",
        netWeightKg: 110000,
        grossWeightKg: 113850,
        lengthCm: 110,
        widthCm: 110,
        heightCm: 85,
        totalCbm: 113.14,
        lotNumber: "LOT-2025-A388",
        productionDate: offsetDate(-7),
        labelSampleUploaded: true,
        eximeraLabelApproved: true,
        status: "paketleniyor",
      },
      {
        id: "pkg_a2",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        productCode: "AC-GLV-250A",
        productName: "Sıcak Daldırma Galvanizli Çelik Tel 2.50 mm",
        originCountry: "Türkiye",
        packagingType: "VCI Streç + Çelik Çemberli Z2 Kangal / ISPM-15 Palet",
        cartonCount: 320,
        palletCount: 160,
        qtyPerCarton: 500,
        unit: "Kg",
        netWeightKg: 160000,
        grossWeightKg: 165600,
        lengthCm: 110,
        widthCm: 110,
        heightCm: 85,
        totalCbm: 164.56,
        lotNumber: "LOT-2025-A412",
        productionDate: offsetDate(-2),
        labelSampleUploaded: true,
        eximeraLabelApproved: false,
        status: "etiket_onayi_bekliyor",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(loadingPreparations)
    .values({
      id: "load_a1",
      organizationId: org1,
      orderId: "po_a4",
      poNumber: "EXM-PO-2025-104160",
      readyDate: offsetDate(2),
      cartonCount: 220,
      palletCount: 110,
      netWeightKg: 110000,
      grossWeightKg: 113850,
      loadingAddress: "GOSB İhsan Dede Cad. No:142, Rampa 3-4, Gebze / Kocaeli",
      addressVerified: true,
      checklist: [
        { label: "ISPM-15 ısıl işlem damgaları kontrol edildi", checked: true },
        { label: "EXIMERA onaylı QR koli/palet etiketleri yapıştırıldı", checked: true },
        { label: "Yasal menşe (Made in Türkiye) ibareleri doğrulandı", checked: true },
        { label: "Forklift ve yükleme rampası boş/hazır", checked: true },
        { label: "Konteyner temizlik & kuru zemin fotoğrafı çekilecek", checked: false },
        { label: "Yükleme sonrası mühür fotoğrafı yüklenecek", checked: false },
      ],
      containerNo: "MSCU-742918-4",
      sealNo: "",
      vehiclePlate: "41 EXM 340",
      photoNotes: "5 × 20'DC konteyner parti yükleme için rampa planı hazır (taşıyıcı & navlun EXIMERA Forwarder Portalında yönetilir).",
      status: "yuklemeye_hazir",
    })
    .onConflictDoNothing();

  // Order Documents (including missing mandatory docs!)
  await db
    .insert(orderDocuments)
    .values([
      {
        id: "od_a1",
        organizationId: org1,
        orderId: "po_a4",
        poNumber: "EXM-PO-2025-104160",
        docType: "Commercial Invoice",
        isMandatory: true,
        status: "onaylandi",
        documentNo: "ANC-2025-000412",
        documentDate: offsetDate(-2),
        versionNo: 1,
        fileId: "file_a_kapasite",
        fileName: "Commercial-Invoice-104160.pdf",
        ocrExtractedData: {
          "Fatura No": "ANC-2025-000412",
          "Toplam Tutar": "101,750.00 USD",
          "Incoterms": "FOB Evyap",
          "Alıcı (Tek Muhatap)": "EXIMERA SUPPLY CHAIN A.Ş.",
        },
        ocrHumanVerified: true,
        ocrVerifiedBy: "Canan Öztürk",
        dueDate: offsetDate(1),
      },
      {
        id: "od_a2",
        organizationId: org1,
        orderId: "po_a4",
        poNumber: "EXM-PO-2025-104160",
        docType: "Packing List",
        isMandatory: true,
        status: "inceleniyor",
        documentNo: "PL-2025-104160",
        documentDate: offsetDate(-1),
        versionNo: 1,
        fileId: "file_a_kapasite",
        fileName: "Packing-List-104160.pdf",
        ocrExtractedData: {
          "Koli / Kangal": "220 Adet",
          "Palet": "110 ISPM-15",
          "Net Ağırlık": "110,000 kg",
          "Brüt Ağırlık": "113,850 kg",
        },
        ocrHumanVerified: false, // Awaiting mandatory human verification!
        dueDate: offsetDate(1),
      },
      {
        id: "od_a3",
        organizationId: org1,
        orderId: "po_a4",
        poNumber: "EXM-PO-2025-104160",
        docType: "Certificate of Origin",
        isMandatory: true,
        status: "bekliyor",
        dueDate: offsetDate(1),
      },
      {
        id: "od_a4",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        docType: "Certificate of Analysis",
        isMandatory: true,
        status: "bekliyor",
        dueDate: offsetDate(5),
      },
      {
        id: "od_a5",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        docType: "Fumigation Certificate",
        isMandatory: true,
        status: "revizyon_istendi",
        documentNo: "FUM-2025-882",
        revisionNote: "ISPM-15 palet adedi 150 yazılmış, 160 palet olarak güncellenmeli.",
        dueDate: offsetDate(6),
      },
      {
        id: "od_a6",
        organizationId: org1,
        orderId: "po_a2",
        poNumber: "EXM-PO-2025-104195",
        docType: "Product Test Report",
        isMandatory: true,
        status: "bekliyor",
        dueDate: offsetDate(4),
      },
    ])
    .onConflictDoNothing();

  // Dynamic Payment Milestones (Not hardcoded — varies per order!)
  await db
    .insert(paymentMilestones)
    .values([
      // PO 1: 30 / 50 / 20
      {
        id: "pm_a1_1",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        milestoneOrder: 1,
        titleTr: "Sipariş Onayı Avansı",
        triggerCondition: "EXM-PO teyidi ve proforma fatura",
        percentage: 30,
        amount: 45120,
        currency: "USD",
        dueDate: offsetDate(-14),
        status: "odendi",
        paymentReference: "SWIFT-EXM-2025-4410",
        paidAt: offsetDate(-15),
      },
      {
        id: "pm_a1_2",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        milestoneOrder: 2,
        titleTr: "AQL Kalite Raporu Onayı",
        triggerCondition: "%100 üretim + AQL 1.5 onay",
        percentage: 50,
        amount: 75200,
        currency: "USD",
        dueDate: offsetDate(8),
        status: "bekliyor",
      },
      {
        id: "pm_a1_3",
        organizationId: org1,
        orderId: "po_a1",
        poNumber: "EXM-PO-2025-104218",
        milestoneOrder: 3,
        titleTr: "Yükleme ve Evrak Teslimi",
        triggerCondition: "Mühürlü konteyner + tam evrak seti",
        percentage: 20,
        amount: 30080,
        currency: "USD",
        dueDate: offsetDate(18),
        status: "bekliyor",
      },
      // PO 4: 30 / 50 / 20
      {
        id: "pm_a4_1",
        organizationId: org1,
        orderId: "po_a4",
        poNumber: "EXM-PO-2025-104160",
        milestoneOrder: 1,
        titleTr: "Sipariş Onayı Avansı",
        triggerCondition: "PO teyidi",
        percentage: 30,
        amount: 30525,
        currency: "USD",
        dueDate: offsetDate(-30),
        status: "odendi",
        paymentReference: "SWIFT-EXM-2025-3902",
        paidAt: offsetDate(-30),
      },
      {
        id: "pm_a4_2",
        organizationId: org1,
        orderId: "po_a4",
        poNumber: "EXM-PO-2025-104160",
        milestoneOrder: 2,
        titleTr: "AQL Kalite Raporu Onayı",
        triggerCondition: "FQC-2025-0361 onaylandı",
        percentage: 50,
        amount: 50875,
        currency: "USD",
        dueDate: offsetDate(5),
        status: "hak_edildi",
      },
      {
        id: "pm_a4_3",
        organizationId: org1,
        orderId: "po_a4",
        poNumber: "EXM-PO-2025-104160",
        milestoneOrder: 3,
        titleTr: "Yükleme ve Evrak Teslimi",
        triggerCondition: "Menşe + Packing List onayı sonrası",
        percentage: 20,
        amount: 20350,
        currency: "USD",
        dueDate: offsetDate(12),
        status: "bekliyor",
      },
      // PO 2: 30 / 40 / 30
      {
        id: "pm_a2_1",
        organizationId: org1,
        orderId: "po_a2",
        poNumber: "EXM-PO-2025-104195",
        milestoneOrder: 1,
        titleTr: "Sipariş Onayı Avansı",
        triggerCondition: "PO teyidi",
        percentage: 30,
        amount: 30780,
        currency: "USD",
        dueDate: offsetDate(-25),
        status: "odendi",
        paymentReference: "SWIFT-EXM-2025-4105",
        paidAt: offsetDate(-24),
      },
      {
        id: "pm_a2_2",
        organizationId: org1,
        orderId: "po_a2",
        poNumber: "EXM-PO-2025-104195",
        milestoneOrder: 2,
        titleTr: "Üretim %100 Tamamlama",
        triggerCondition: "95 Ton üretim + test raporu",
        percentage: 40,
        amount: 41040,
        currency: "USD",
        dueDate: offsetDate(10),
        status: "bekliyor",
      },
      {
        id: "pm_a2_3",
        organizationId: org1,
        orderId: "po_a2",
        poNumber: "EXM-PO-2025-104195",
        milestoneOrder: 3,
        titleTr: "Yükleme & Evrak Teslimi",
        triggerCondition: "FOB teslim",
        percentage: 30,
        amount: 30780,
        currency: "USD",
        dueDate: offsetDate(16),
        status: "bekliyor",
      },
    ])
    .onConflictDoNothing();

  // Supplier Invoices
  await db
    .insert(supplierInvoices)
    .values([
      {
        id: "inv_a1",
        organizationId: org1,
        orderId: "po_a5",
        poNumber: "EXM-PO-2025-104088",
        invoiceNo: "ANC2025000000310",
        invoiceDate: offsetDate(-32),
        dueDate: offsetDate(-17),
        amount: 67600,
        paidAmount: 67600,
        currency: "USD",
        paymentTerms: "%30 Avans / %70 Teslim",
        status: "odendi",
        paymentReference: "SWIFT-EXM-2025-3298",
        createdBy: "Canan Öztürk",
      },
      {
        id: "inv_a2",
        organizationId: org1,
        orderId: "po_a1",
        milestoneId: "pm_a1_1",
        poNumber: "EXM-PO-2025-104218",
        invoiceNo: "ANC2025000000385",
        invoiceDate: offsetDate(-17),
        dueDate: offsetDate(-14),
        amount: 45120,
        paidAmount: 45120,
        currency: "USD",
        paymentTerms: "%30 Sipariş Onayı Avansı",
        status: "odendi",
        paymentReference: "SWIFT-EXM-2025-4410",
        createdBy: "Canan Öztürk",
      },
      {
        id: "inv_a3",
        organizationId: org1,
        orderId: "po_a4",
        milestoneId: "pm_a4_2",
        poNumber: "EXM-PO-2025-104160",
        invoiceNo: "ANC2025000000412",
        invoiceDate: offsetDate(-2),
        dueDate: offsetDate(5),
        amount: 50875,
        paidAmount: 0,
        currency: "USD",
        paymentTerms: "%50 AQL Kalite Raporu Onayı",
        status: "onaylandi",
        missingDocsNote: "",
        notes: "EXIMERA merkez ödeme sırasına alındı.",
        createdBy: "Canan Öztürk",
      },
      {
        id: "inv_a4",
        organizationId: org1,
        orderId: "po_a4",
        milestoneId: "pm_a4_3",
        poNumber: "EXM-PO-2025-104160",
        invoiceNo: "ANC2025000000419",
        invoiceDate: offsetDate(-1),
        dueDate: offsetDate(12),
        amount: 20350,
        paidAmount: 0,
        currency: "USD",
        paymentTerms: "%20 Yükleme ve Evrak Teslimi",
        status: "inceleniyor",
        missingDocsNote: "Certificate of Origin yüklenmesi bekleniyor.",
        createdBy: "Canan Öztürk",
      },
    ])
    .onConflictDoNothing();

  // Performance Scores for Org 1 (11 scored, 1 null to demonstrate "no fabricated score" rule!)
  const org1Scores: [string, number | null, number, string][] = [
    ["product_quality", 94, 14, "AQL kabul oranı %98.7"],
    ["price_competitiveness", 86, 12, "EXIMERA hedef fiyat bandıyla uyumlu"],
    ["production_capacity", 92, 6, "50.400 Ton/yıl kurulu kapasite"],
    ["lead_time_performance", 81, 10, "1 siparişte hammadde kaynaklı gecikme"],
    ["certificate_compliance", 84, 6, "1 sektörel belge yenileme sürecinde"],
    ["on_time_delivery", 88, 11, "11 sevkiyatın 10'u zamanında hazır"],
    ["quote_turnaround", 95, 16, "Ortalama 14 saat dönüş süresi"],
    ["financial_reliability", 93, 4, "Düzenli faturalama ve tam uyum"],
    ["technical_capability", 91, 8, "EN 10244-2 & ASTM laboratuvar altyapısı"],
    ["document_accuracy", 87, 15, "İlk seferde onay oranı %87"],
    ["communication", 96, 20, "Hızlı operasyonel geri bildirim"],
    ["capa_performance", null, 0, "Dönem içinde kapanan CAPA örneklemi yetersiz"], // Deliberately NULL!
  ];
  for (const [code, score, sampleSize, note] of org1Scores) {
    await db
      .insert(performanceScores)
      .values({
        id: `ps_a_${code}`,
        organizationId: org1,
        period: "2025-Q2",
        criterionCode: code,
        score,
        sampleSize,
        note,
      })
      .onConflictDoNothing();
  }

  // Tasks, Messages, Notifications, Announcements
  await db
    .insert(tasks)
    .values([
      {
        id: "tsk_a1",
        organizationId: org1,
        title: "EXM-RFQ-2025-0412 (240 Ton Galvanizli Tel) için FOB teklif hazırla",
        description: "Son teklif tarihi yaklaşıyor. Hamburg teslimatı için EN 10244-2 Class A birim fiyat ve termin girin.",
        module: "rfq",
        relatedRef: "EXM-RFQ-2025-0412",
        priority: "kritik",
        status: "acik",
        assignedToName: "Selin Demirtaş",
        assignedRole: "sales_manager",
        dueDate: offsetDate(3),
        source: "eximera",
      },
      {
        id: "tsk_a2",
        organizationId: org1,
        title: "EXM-PO-2025-104160 için Certificate of Origin (Menşe) yükle",
        description: "Yükleme öncesi zorunlu evrak setinin tamamlanması ve %20 hakedişin açılması için gerekli.",
        module: "evrak",
        relatedRef: "EXM-PO-2025-104160",
        priority: "kritik",
        status: "acik",
        assignedToName: "Canan Öztürk",
        assignedRole: "document_controller",
        dueDate: offsetDate(1),
        source: "rule_engine",
      },
      {
        id: "tsk_a3",
        organizationId: org1,
        title: "ISO 14001:2015 sertifikası yenileme belgesini yükle (21 gün kaldı)",
        description: "Bureau Veritas yenileme denetim sertifikası yüklendiğinde uyarı otomatik kapanacaktır.",
        module: "belge",
        relatedRef: "BV-14001-77412",
        priority: "yuksek",
        status: "devam_ediyor",
        assignedToName: "Zeynep Aydın",
        assignedRole: "quality_manager",
        dueDate: offsetDate(14),
        source: "rule_engine",
      },
      {
        id: "tsk_a4",
        organizationId: org1,
        title: "EXM-PO-2025-104244 v2 taşlanmış profil numunesini kargola",
        description: "Numune onayı alınmadan seri üretim başlatılamaz.",
        module: "numune",
        relatedRef: "EXM-PO-2025-104244",
        priority: "yuksek",
        status: "devam_ediyor",
        assignedToName: "Murat Yıldırım",
        assignedRole: "production_manager",
        dueDate: offsetDate(2),
        source: "eximera",
      },
      {
        id: "tsk_a5",
        organizationId: org1,
        title: "NCR-2025-0019 kök neden doğrulama ve ikame kangal test raporu",
        description: "Yüksek karbonlu 3.20 mm telde 2 ikame kangalın çinko kalınlık raporu eklenecek.",
        module: "kalite",
        relatedRef: "NCR-2025-0019",
        priority: "yuksek",
        status: "acik",
        assignedToName: "Zeynep Aydın",
        assignedRole: "quality_manager",
        dueDate: offsetDate(4),
        source: "ai_agent",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(conversations)
    .values([
      {
        id: "conv_a1",
        organizationId: org1,
        channelType: "siparis",
        relatedRef: "EXM-PO-2025-104195",
        subject: "EXM-PO-2025-104195 Ek Vardiya & Revize Termin Teyidi",
        eximeraCounterpart: "EXIMERA Üretim Koordinasyon Masası",
        status: "yanit_bekliyor",
      },
      {
        id: "conv_a2",
        organizationId: org1,
        channelType: "rfq",
        relatedRef: "EXM-RFQ-2025-0396",
        subject: "EXM-RFQ-2025-0396 v2 Fiyat Revizyon Görüşmesi",
        eximeraCounterpart: "EXIMERA Satın Alma Ekibi",
        status: "acik",
      },
      {
        id: "conv_a3",
        organizationId: org1,
        channelType: "evrak",
        relatedRef: "EXM-PO-2025-104218",
        subject: "Fumigation Sertifikası Palet Adedi Düzeltmesi",
        eximeraCounterpart: "EXIMERA İhracat Dokümantasyon Masası",
        status: "acik",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(messages)
    .values([
      {
        id: "msg_a1",
        organizationId: org1,
        conversationId: "conv_a1",
        senderSide: "eximera",
        senderName: "Deniz Kaya (EXIMERA)",
        senderRole: "Key Account Manager",
        body: "Merhaba Murat Bey, EXM-PO-2025-104195 için ilettiğiniz hammadde kaynaklı 8 günlük gecikme kaydı alındı. Pazar ek vardiyası ile güncel günlük üretim hedefini teyit edebilir misiniz?",
      },
      {
        id: "msg_a2",
        organizationId: org1,
        conversationId: "conv_a1",
        senderSide: "uretici",
        senderName: "Murat Yıldırım",
        senderRole: "Üretim Müdürü",
        body: "Merhaba Deniz Bey, yedek C62D filmaşin partisi giriş kontrolünden onaylı geçti. GLV-H2 hattında günde 7.5 Ton planladık, kalan 36 Ton 5 gün içinde nihai kontrole hazır olacak.",
      },
      {
        id: "msg_a3",
        organizationId: org1,
        conversationId: "conv_a2",
        senderSide: "eximera",
        senderName: "Burak Şen (EXIMERA)",
        senderRole: "Sourcing Specialist",
        body: "Selin Hanım, QT-2025-0108 v2 teklifiniz incelendi. FOB 1.060 USD/Ton ve 18 gün termin sağlanabilirse siparişi haftaya onaylayabiliriz. Portal üzerinden v3 revizyon iletebilirsiniz.",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(notifications)
    .values([
      {
        id: "ntf_a1",
        organizationId: org1,
        type: "kritik",
        title: "Üretim Gecikme Alarmı: EXM-PO-2025-104195",
        body: "Planlanan üretim bitiş tarihi geçti (%62 tamamlandı). EXIMERA koordinasyon masası bilgilendirildi.",
        linkUrl: "/uretici/panel/uretim",
        isRead: false,
      },
      {
        id: "ntf_a2",
        organizationId: org1,
        type: "kritik",
        title: "Sertifika Süresi Kritik (21 Gün): ISO 14001:2015",
        body: "Bureau Veritas BV-14001-77412 belgesinin süresi 21 gün içinde doluyor.",
        linkUrl: "/uretici/panel/belgeler",
        isRead: false,
      },
      {
        id: "ntf_a3",
        organizationId: org1,
        type: "uyari",
        title: "Yeni RFQ Atandı: EXM-RFQ-2025-0412",
        body: "240 Ton Sıcak Daldırma Galvanizli Tel 2.50 mm — Son teklif 3 gün içinde.",
        linkUrl: "/uretici/panel/rfq",
        isRead: false,
      },
      {
        id: "ntf_a4",
        organizationId: org1,
        type: "basari",
        title: "Hakediş Faturası Onaylandı: ANC2025000000412",
        body: "EXM-PO-2025-104160 için $50.875,00 tutarlı AQL kalite hakediş faturanız onaylandı.",
        linkUrl: "/uretici/panel/finans",
        isRead: true,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(announcements)
    .values([
      {
        id: "ann_1",
        title: "EXIMERA 2025 Koli & Palet QR Etiket Standardı Güncellendi",
        body: "Tüm ihracat yüklemelerinde portaldan üretilen QR kodlu EXIMERA koli etiketinin streç film dışına su geçirmez şekilde yapıştırılması ve yasal menşe bilgisinin görünür kalması zorunludur.",
        category: "Operasyon",
        publishedAt: offsetDate(-10),
        isActive: true,
      },
      {
        id: "ann_2",
        title: "Sertifika Süresi Otomatik Takip ve Ürün Bazlı Askıya Alma",
        body: "Geçerlilik tarihi 60 ve 30 gün kala otomatik uyarı üretilir. Süresi dolan zorunlu sertifika yalnızca bağlı olduğu ürün kartını etkiler; diğer aktif ürünleriniz etkilenmez.",
        category: "Uyum & Kalite",
        publishedAt: offsetDate(-22),
        isActive: true,
      },
    ])
    .onConflictDoNothing();

  // Integration Events & Audit Logs
  await db
    .insert(integrationEvents)
    .values([
      {
        id: "ie_1",
        organizationId: org1,
        sourceSystem: "EXIMERA_CORE",
        targetSystem: "MANUFACTURER_PORTAL",
        eventType: "PO_ASSIGNED",
        orderReference: "EXM-PO-2025-104244",
        idempotencyKey: "idem-core-po-104244-v1",
        payloadVersion: "1.0",
        status: "basarili",
        strippedSensitiveFields: ["buyerName", "buyerAddress", "buyerEmail", "eximeraSalesPrice", "eximeraMargin"],
        payloadSummary: { poNumber: "EXM-PO-2025-104244", quantity: 140, unit: "Ton", incoterm: "FCA" },
      },
      {
        id: "ie_2",
        organizationId: org1,
        sourceSystem: "EXIMERA_CORE",
        targetSystem: "MANUFACTURER_PORTAL",
        eventType: "RFQ_ASSIGNED",
        orderReference: "EXM-RFQ-2025-0412",
        idempotencyKey: "idem-core-rfq-0412-v1",
        payloadVersion: "1.0",
        status: "basarili",
        strippedSensitiveFields: ["endBuyer", "buyerContact", "otherSupplierQuotes"],
        payloadSummary: { rfqCode: "EXM-RFQ-2025-0412", quantity: 240, destinationPort: "Hamburg Limanı" },
      },
      {
        id: "ie_3",
        organizationId: org1,
        sourceSystem: "MANUFACTURER_PORTAL",
        targetSystem: "EXIMERA_CORE",
        eventType: "DELAY_REPORTED",
        orderReference: "EXM-PO-2025-104195",
        idempotencyKey: "idem-mfg-delay-104195-1",
        payloadVersion: "1.0",
        status: "basarili",
        strippedSensitiveFields: [],
        payloadSummary: { poNumber: "EXM-PO-2025-104195", delayDays: 8, reasonCategory: "hammadde" },
      },
      {
        id: "ie_4",
        organizationId: org1,
        sourceSystem: "MANUFACTURER_PORTAL",
        targetSystem: "EXIMERA_CORE",
        eventType: "WIP_UPDATED",
        orderReference: "EXM-PO-2025-104218",
        idempotencyKey: "idem-mfg-wip-104218-75",
        payloadVersion: "1.0",
        status: "hata",
        retryCount: 1,
        strippedSensitiveFields: [],
        payloadSummary: { poNumber: "EXM-PO-2025-104218", progressPct: 75 },
        errorMessage: "Geçici ağ zaman aşımı (EXIMERA CORE 504) — Yeniden deneme kuyruğunda.",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(auditLogs)
    .values([
      {
        id: "alog_seed_1",
        organizationId: org1,
        userId: "usr_a_owner",
        userEmail: "sahip@anadolucelik.com.tr",
        roleCode: "manufacturer_owner",
        action: "ORDER_CONFIRMED",
        entityType: "purchase_order",
        entityId: "EXM-PO-2025-104218",
        ipAddress: "127.0.0.1",
        details: { note: "Sipariş onaylandı ve GLV-H1 hattına atandı" },
        severity: "info",
      },
      {
        id: "alog_seed_2",
        organizationId: org1,
        userId: "usr_a_qual",
        userEmail: "kalite@anadolucelik.com.tr",
        roleCode: "quality_manager",
        action: "NCR_CREATED",
        entityType: "ncr",
        entityId: "NCR-2025-0021",
        ipAddress: "127.0.0.1",
        details: { severity: "orta", defectCategory: "Kaplama Kalınlığı Sapması" },
        severity: "warning",
      },
    ])
    .onConflictDoNothing();

  // ============================================================================
  // AI AGENTS, RULES, KNOWLEDGE BASE, ALERTS & PENDING APPROVALS
  // ============================================================================
  const agents = [
    ["ag_1", "manufacturer_assistant", "Manufacturer Assistant", "Genel Üretici Asistanı", "dashboard:read", "Portal kullanımı, günlük görevler, genel firma/sipariş/RFQ özeti ve EXIMERA prosedürleri.", ["Günlük özet", "Görev oluşturma", "Bilgi tabanı", "Ekran yönlendirme"], ["Bugün tamamlamam gereken işler neler?", "EXIMERA kapalı devre iş modeli nedir?"]],
    ["ag_2", "production_planning_agent", "Production Planning Agent", "Üretim Planlama Ajanı", "production:read", "Üretim takvimi, hat kapasite analizi, termin riski ve gecikme tespiti.", ["Kapasite analizi", "WIP takibi", "Gecikme analizi", "Termin taslağı"], ["Bu ayki üretim kapasitemizin ne kadarı dolu?", "Üretimde gecikme yaşayan siparişlerimi listele", "Bu hafta üretimi bitmesi gereken siparişleri göster"]],
    ["ag_3", "procurement_rfq_agent", "Procurement & RFQ Agent", "RFQ & Teklif Ajanı", "rfq:read", "Atanmış RFQ analizi, son teklif tarihleri, teklif versiyonları ve MOQ kontrolü.", ["RFQ önceliklendirme", "Teklif durumu", "Son tarih uyarısı"], ["Bekleyen RFQ taleplerimi ve son teklif tarihlerini göster", "Son verdiğim tekliflerin durumunu söyle"]],
    ["ag_4", "quality_management_agent", "Quality Management Agent", "Kalite Yönetimi Ajanı", "quality:read", "İç kalite kontrol oranları, NCR analizi, tekrarlanan hata tespiti ve CAPA takibi.", ["Kabul oranı hesabı", "Tekrarlanan hata", "Açık NCR özeti"], ["Son siparişlerimde tekrarlanan kalite sorunları var mı?"]],
    ["ag_5", "document_assistant", "Document Assistant", "Belge & Sertifika Asistanı", "documents:read", "Eksik sipariş evrakları, 30/60 gün sertifika geçerlilik uyarıları ve yükleme rehberi.", ["Eksik evrak tarama", "Sertifika süre analizi", "Sipariş evrak kontrolü"], ["Belgelerimde eksik olanları bul", "EXM-PO-2025-104160 siparişim için hangi belgeler eksik?"]],
    ["ag_6", "packaging_assistant", "Packaging Assistant", "Paketleme & CBM Asistanı", "packaging:read", "Anlık koli CBM hesaplaması, ağırlık kontrolü ve EXIMERA etiket onay takibi.", ["CBM hesaplayıcı", "Konteyner tahmini", "Etiket onay kontrolü"], ["110x110x85 60 koli kaç CBM yapar?", "Paketleme ve etiket onay durumlarımı göster"]],
    ["ag_7", "finance_assistant", "Finance Assistant", "Finans & Hakediş Asistanı", "finance:read", "Hakediş aşamaları, fatura vadeleri ve bekleyen alacak özeti (RBAC korumalı).", ["Vade takibi", "Hakediş özeti", "Fatura eksik evrakı"], ["Ödemesi yaklaşan faturalarım hangileri?"]],
    ["ag_8", "supplier_performance_agent", "Supplier Performance Assistant", "Tedarikçi Performans Asistanı", "profile:read", "Üreticinin kendi 12 kriterli ağırlıklı EXIMERA performans skor kartı analizi.", ["Skor kartı dökümü", "Eksik veri bildirimi", "Gelişim önerisi"], ["EXIMERA siparişlerindeki teslimat performansımı göster"]],
  ] as const;

  for (const [id, code, name, nameTr, requiredPermission, descriptionTr, capabilities, samplePrompts] of agents) {
    await db
      .insert(aiAgents)
      .values({
        id,
        code,
        name,
        nameTr,
        requiredPermission,
        descriptionTr,
        capabilities: [...capabilities],
        samplePrompts: [...samplePrompts],
        isActive: true,
      })
      .onConflictDoNothing();
  }

  const ruleRows = [
    ["rule_1", "PRODUCTION_DELAY_WARNING", "Üretim Gecikme Uyarısı", "uretim", "Planlanan üretim bitiş tarihi geçmiş ve tamamlanma oranı %100 değil.", "production_delay", 0, "Gecikme uyarısı üret, üretici & EXIMERA bildirimi ve yeni termin talebi oluştur.", "kritik", 1],
    ["rule_2", "MISSING_DOCUMENT_WARNING", "Eksik Zorunlu Sipariş Evrakı", "evrak", "Aktif sipariş için zorunlu ihracat belgesi yüklenmemiş veya revizyonda.", "missing_order_doc", 0, "Eksik belge uyarısı ve doküman sorumlusu için aksiyon kaydı aç.", "yuksek", 2],
    ["rule_3", "CERTIFICATE_EXPIRY_30D", "Sertifika Kritik Süre (≤30 Gün)", "belge", "Firma veya ürün sertifikasının geçerlilik süresine 30 gün veya daha az kaldı / süresi doldu.", "cert_expiry_30", 30, "Kritik yenileme uyarısı oluştur; süre dolduysa yalnız zorunlu bağlı ürünü işaretle.", "kritik", 3],
    ["rule_4", "CERTIFICATE_EXPIRY_60D", "Sertifika Erken Uyarı (31-60 Gün)", "belge", "Sertifika geçerlilik tarihine 60 günden az kaldı.", "cert_expiry_60", 60, "Yenileme planlama uyarısı oluştur.", "uyari", 4],
    ["rule_5", "CAPACITY_OVERLOAD_WARNING", "Üretim Hattı Kapasite Yoğunluğu", "kapasite", "Üretim hattı aylık doluluk oranı %85 eşiğini aştı.", "capacity_overload", 85, "Kapasite yoğunluğu uyarısı ver ve ek vardiya / alternatif hat öner.", "uyari", 5],
    ["rule_6", "SAMPLE_GATE_BLOCK", "Numune Teknik Onay Kapısı", "numune", "Numune onaylanmadan seri üretim aşamasına geçilmesini engelle.", "sample_gate_block", 0, "Seri üretim kilidi uyarısı göster (EXIMERA istisnası hariç).", "uyari", 6],
    ["rule_7", "NCR_REPEAT_ALERT", "Açık Kritik Kalite Uygunsuzluğu", "kalite", "Yüksek veya kritik önemde açık NCR kaydı mevcut.", "ncr_open_critical", 0, "Kalite müdürüne kritik CAPA takip uyarısı oluştur.", "kritik", 7],
    ["rule_8", "QUOTE_DEADLINE_SOON", "Yaklaşan RFQ Son Teklif Tarihi", "rfq", "Açık RFQ talebinin son teklif tarihine 5 gün veya daha az kaldı.", "quote_deadline_soon", 5, "Satış müdürüne acil teklif hazırlama uyarısı oluştur.", "uyari", 8],
  ] as const;

  for (const [id, code, nameTr, module, conditionDescTr, conditionType, thresholdValue, actionDescTr, severity, priority] of ruleRows) {
    await db
      .insert(aiRules)
      .values({
        id,
        code,
        nameTr,
        module,
        conditionDescTr,
        conditionType,
        thresholdValue,
        actionDescTr,
        severity: severity === "yuksek" ? "uyari" : severity,
        priority,
        versionNo: 1,
        isActive: true,
      })
      .onConflictDoNothing();
  }

  const kbRows = [
    ["kb_1", "PROC-MODEL-01", "Ticari Model", "EXIMERA Kapalı Devre İş Modeli", "EXIMERA bir pazaryeri değildir. Temel ticari ilke: TEK TEDARİKÇİ – TEK FATURA – TEK MUHATAP – TEK SORUMLULUK. Üretici doğrudan EXIMERA'dan görev alır, EXIMERA'ya teklif verir, EXIMERA ile sözleşme yapar ve faturasını EXIMERA'ya düzenler. Nihai alıcı kimliği, satış fiyatı ve marj bilgileri üretici portalında yer almaz.", ["is modeli", "eximera", "kapali devre", "alici", "fatura", "pazaryeri"]],
    ["kb_2", "PROC-SAMPLE-02", "Numune & Üretim", "Seri Üretim Öncesi Numune Onay Kuralı", "Numune süreci seri üretimin zorunlu ön koşuludur. Teknik onay (Onaylandı) alınmadan seri üretim aşamalarına (%25/%50/%75/%100) geçilemez. İstisnai durumlar yalnızca EXIMERA yetkili onayı ve istisna kaydıyla açılabilir.", ["numune", "seri uretim", "onay", "kilit", "istisna"]],
    ["kb_3", "PROC-LABEL-03", "Paketleme", "EXIMERA Etiketleme ve Yasal Menşe Kuralı", "Portal üzerinden üretilen PDF/QR EXIMERA koli etiketleri her koli ve paletin dış yüzeyine uygulanmalıdır. EXIMERA etiket örneği onayı alınmadan paketleme aşaması tamamlanmış sayılmaz. Yasal olarak zorunlu üretici ve menşe (Made in Türkiye) bilgileri kesinlikle kaldırılamaz.", ["etiket", "qr", "barkod", "mense", "paketleme", "koli"]],
    ["kb_4", "PROC-CERT-04", "Belgeler", "Sertifika Geçerlilik ve Otomatik Askıya Alma", "Sistem tüm sertifika son geçerlilik tarihlerini günlük izler: 60 gün önce erken uyarı, 30 gün önce kritik bildirim üretir. Sertifika süresi dolduğunda otomatik askıya alma yalnızca o sertifikanın zorunlu olduğu ürün ve siparişlere uygulanır; firmanın tüm kataloğu durdurulmaz.", ["sertifika", "iso", "60 gun", "30 gun", "aski", "yenileme"]],
    ["kb_5", "PROC-FIN-05", "Finans", "Hakediş, Faturalama ve Ödeme Onayı", "Her siparişin ödeme koşulları dinamiktir (ör. %30 sipariş onayı, %50 AQL kalite onayı, %20 yükleme ve evrak teslimi). Üretici faturasını ve ödeme talebini portal üzerinden iletir; ödeme onayı ve banka transferi yalnızca EXIMERA merkez yetkili birimlerince yapılır. AI kendi başına ödeme yapamaz.", ["hakedis", "fatura", "odeme", "vade", "avans"]],
    ["kb_6", "PROC-AI-06", "Karar Zekâsı", "AI Agentic İşlemler ve İnsan Onayı Sınırları", "AI asistanları görev oluşturma, eksik belge tarama, CBM hesaplama ve raporlama yapabilir. Ancak teklif gönderme, sipariş ticari koşulu değiştirme, kesin termin değişikliği, NCR kapatma, fatura onaylama ve sipariş kabul/iptal işlemlerinde yetkili kullanıcı onayı zorunludur.", ["ai", "asistan", "onay", "agent", "kural", "karar"]],
  ] as const;

  for (const [id, code, category, titleTr, contentTr, keywords] of kbRows) {
    await db
      .insert(aiKnowledgeDocuments)
      .values({ id, code, category, titleTr, contentTr, keywords: [...keywords], versionNo: 1, isActive: true })
      .onConflictDoNothing();
  }

  await db
    .insert(aiAlerts)
    .values([
      {
        id: "aial_seed_1",
        organizationId: org1,
        ruleCode: "PRODUCTION_DELAY_WARNING",
        severity: "kritik",
        titleTr: "Üretim Gecikme Uyarısı: EXM-PO-2025-104195",
        detailTr: "Yüksek Karbonlu Galvanizli Yaylık Tel 3.20 mm — Planlanan bitiş tarihi geçti, tamamlanma %62.",
        relatedRef: "EXM-PO-2025-104195",
        linkUrl: "/uretici/panel/uretim",
        status: "aktif",
      },
      {
        id: "aial_seed_2",
        organizationId: org1,
        ruleCode: "CERTIFICATE_EXPIRY_30D",
        severity: "kritik",
        titleTr: "Süresi Dolan Sertifika: EN 10219-1 CE",
        detailTr: "Belge süresi 6 gün önce doldu. Yalnızca bağlı ürün (AC-BRU-114) sertifika askısına alındı.",
        relatedRef: "SZU-CE-2023-5509",
        linkUrl: "/uretici/panel/belgeler",
        status: "aktif",
      },
      {
        id: "aial_seed_3",
        organizationId: org1,
        ruleCode: "CERTIFICATE_EXPIRY_30D",
        severity: "kritik",
        titleTr: "Kritik Sertifika Yenileme (21 gün): ISO 14001:2015",
        detailTr: "BV-14001-77412 geçerlilik süresine 21 gün kaldı.",
        relatedRef: "BV-14001-77412",
        linkUrl: "/uretici/panel/belgeler",
        status: "aktif",
      },
      {
        id: "aial_seed_4",
        organizationId: org1,
        ruleCode: "CAPACITY_OVERLOAD_WARNING",
        severity: "uyari",
        titleTr: "Kapasite Yoğunluğu: GLV-H1 (%91)",
        detailTr: "Sıcak Daldırma Galvaniz Hattı #1 doluluk oranı %91 (1.275 / 1.400 Ton).",
        relatedRef: "GLV-H1",
        linkUrl: "/uretici/panel/kapasite",
        status: "aktif",
      },
      {
        id: "aial_seed_5",
        organizationId: org1,
        ruleCode: "MISSING_DOCUMENT_WARNING",
        severity: "uyari",
        titleTr: "Eksik Sipariş Evrakı: Certificate of Origin",
        detailTr: "EXM-PO-2025-104160 için zorunlu menşe belgesi yüklenmedi.",
        relatedRef: "EXM-PO-2025-104160",
        linkUrl: "/uretici/panel/evraklar",
        status: "aktif",
      },
      {
        id: "aial_seed_6",
        organizationId: org1,
        ruleCode: "QUOTE_DEADLINE_SOON",
        severity: "uyari",
        titleTr: "Yaklaşan RFQ Son Tarihi: EXM-RFQ-2025-0412",
        detailTr: "240 Ton Galvanizli Tel teklifi için 3 gün kaldı.",
        relatedRef: "EXM-RFQ-2025-0412",
        linkUrl: "/uretici/panel/rfq",
        status: "aktif",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(aiRuleExecutions)
    .values({
      id: "airex_seed_1",
      organizationId: org1,
      ruleCode: "PRODUCTION_DELAY_WARNING",
      ruleVersion: 1,
      matchedCount: 1,
      findings: ["EXM-PO-2025-104195: Planlanan bitiş geçmiş, tamamlanma %62."],
      status: "basarili",
      executedBy: "system",
    })
    .onConflictDoNothing();

  await db
    .insert(aiActionApprovals)
    .values([
      {
        id: "aiap_seed_1",
        organizationId: org1,
        agentCode: "production_planning_agent",
        actionType: "update_delivery_date",
        titleTr: "EXM-PO-2025-104195 İçin Revize Termin Bildirimi Taslağı",
        descriptionTr: "Ek vardiya planına göre tahmini yeni bitiş tarihi +5 gün olarak EXIMERA'ya iletilmek üzere taslak hazırlandı. Kesin termin değişikliği için yetkili onayı zorunludur.",
        payload: { poNumber: "EXM-PO-2025-104195", proposedEndDate: offsetDate(5) },
        requiresHumanApproval: true,
        status: "onay_bekliyor",
        requestedBy: "Üretim Planlama Ajanı",
      },
      {
        id: "aiap_seed_2",
        organizationId: org1,
        agentCode: "quality_management_agent",
        actionType: "close_ncr",
        titleTr: "NCR-2025-0021 Kapanış Onay Önerisi",
        descriptionTr: "3 ikame kangal doğrulaması tamamlandı. Uygunsuzluk kapatma işlemi için Kalite Müdürü onayı gereklidir.",
        payload: { ncrNumber: "NCR-2025-0021", orderId: "po_a1" },
        requiresHumanApproval: true,
        status: "onay_bekliyor",
        requestedBy: "Kalite Yönetimi Ajanı",
      },
    ])
    .onConflictDoNothing();

  // ============================================================================
  // ORGANIZATION 2: EGE POLİMER & KİMYA A.Ş. (Strict Isolation Verification Org!)
  // ============================================================================
  const org2 = "org_ege";
  await db
    .insert(organizations)
    .values({
      id: org2,
      code: "EXM-MFG-0002",
      legalName: "Ege Polimer ve Endüstriyel Kimya A.Ş.",
      tradeBrand: "EGE POLİMER",
      status: "kosullu_onaylandi",
      isActive: true,
      country: "Türkiye",
      city: "İzmir",
    })
    .onConflictDoNothing();

  await db
    .insert(manufacturerProfiles)
    .values({
      id: "prof_ege",
      organizationId: org2,
      legalName: "Ege Polimer ve Endüstriyel Kimya A.Ş.",
      tradeBrand: "EGE POLİMER",
      companyType: "Anonim Şirket",
      country: "Türkiye",
      city: "İzmir",
      address: "Aliağa OSB, Petrokimya Bulvarı No:18, Aliağa / İzmir",
      website: "https://egepolimer.com.tr",
      foundedYear: 2011,
      tradeRegistryNo: "IZM-91024",
      taxNumber: "3250881920",
      taxOffice: "Aliağa Vergi Dairesi",
      mainSector: "Plastik ve Polimer",
      subSectors: ["HDPE Granül", "PE100 Boru Hammaddesi"],
      exportCountries: ["Yunanistan", "Bulgaristan", "Mısır", "İspanya"],
      exportExperienceYears: 9,
      employeeCount: 112,
      factoryCount: 1,
      capacitySummary: "Aylık 1.800 Ton HDPE ve PP kompaund granül üretimi.",
      annualRevenueBand: "10M - 25M USD",
      email: "info@egepolimer.com.tr",
      phone: "+90 232 616 30 10",
      presentationSummary: "Aliağa OSB'de yüksek yoğunluklu polietilen (HDPE PE100) ve endüstriyel polimer granül üreticisi.",
    })
    .onConflictDoNothing();

  await db
    .insert(onboardingApplications)
    .values({
      id: "onb_ege",
      organizationId: org2,
      applicationNo: "EXM-ONB-2025-0039",
      status: "kosullu_onaylandi",
      currentStep: 9,
      completionPct: 90,
      reviewerNote: "Deneme siparişleri için koşullu onay verildi; ISO 14001 belgesi bekleniyor.",
    })
    .onConflictDoNothing();

  await db
    .insert(users)
    .values({
      id: "usr_e_owner",
      email: "sahip@egepolimer.com.tr",
      passwordHash: demoPassHash,
      fullName: "Serkan Aksoy",
      title: "Genel Müdür",
      isActive: true,
    })
    .onConflictDoNothing();

  await db
    .insert(organizationUsers)
    .values({
      id: "ou_usr_e_owner",
      organizationId: org2,
      userId: "usr_e_owner",
      roleCode: "manufacturer_owner",
      isDefault: true,
      isActive: true,
    })
    .onConflictDoNothing();

  const fe = await createSampleStorageFile(
    org2,
    "legal",
    "Ege-Polimer-Gizli-Belge.txt",
    "GİZLİ — YALNIZCA EGE POLİMER A.Ş. ERİŞEBİLİR\nAnadolu Çelik bu dosyayı asla indirememelidir!\n"
  );
  await db
    .insert(storedFiles)
    .values({
      id: "file_e_secret",
      organizationId: org2,
      folder: "legal",
      storagePath: fe.storagePath,
      originalName: "Ege-Polimer-Gizli-Belge.txt",
      mimeType: "text/plain",
      sizeBytes: fe.sizeBytes,
      uploadedBy: "Serkan Aksoy",
    })
    .onConflictDoNothing();

  await db
    .insert(manufacturerDocuments)
    .values({
      id: "doc_e_secret",
      organizationId: org2,
      scope: "firma",
      categoryCode: "ticaret_sicil",
      categoryNameTr: "Ticaret Sicil Belgesi",
      title: "Ege Polimer Ticaret Sicil & Gizli Yetki Belgesi",
      documentNo: "IZTO-2025-7710",
      issuer: "İzmir Ticaret Odası",
      issueDate: offsetDate(-60),
      expiryDate: offsetDate(300),
      status: "onaylandi",
      isMandatory: true,
      fileId: "file_e_secret",
    })
    .onConflictDoNothing();

  await db
    .insert(manufacturerFactories)
    .values({
      id: "fac_e_aliaga",
      organizationId: org2,
      code: "TES-IZM-01",
      name: "Aliağa Polimer Kompaund Tesisi",
      country: "Türkiye",
      city: "İzmir",
      address: "Aliağa OSB, Petrokimya Bulvarı No:18, İzmir",
      productionAreaSqm: 9200,
      warehouseAreaSqm: 3400,
      productGroups: ["HDPE PE100", "PP Homopolimer"],
      monthlyCapacity: 1800,
      annualCapacity: 21600,
      capacityUnit: "Ton",
      currentUtilizationPct: 58,
      imageUrl: "/images/factory-kocaeli.png",
    })
    .onConflictDoNothing();

  await db
    .insert(factoryProductionLines)
    .values({
      id: "line_e1",
      organizationId: org2,
      factoryId: "fac_e_aliaga",
      lineCode: "EXT-01",
      name: "Çift Vidalı Ekstrüzyon Hattı #1",
      productGroup: "HDPE PE100 Siyah Granül",
      monthlyCapacity: 1800,
      allocatedCapacity: 1040,
      unit: "Ton",
      shifts: 2,
      status: "calisiyor",
    })
    .onConflictDoNothing();

  await db
    .insert(products)
    .values({
      id: "prod_e1",
      organizationId: org2,
      code: "EP-HDPE-100B",
      name: "HDPE PE100 Siyah Basınçlı Boru Granülü",
      categoryCode: "plastik_polimer",
      categoryNameTr: "Plastik ve Polimer",
      subCategory: "HDPE",
      description: "İçme suyu ve gaz borusu üretimine uygun yüksek yoğunluklu polietilen granül.",
      specifications: { MFI: "0.25 g/10dk (190°C/5kg)", Yoğunluk: "0.959 g/cm³", "Karbon Siyahı": "%2.25" },
      hsCode: "3901.20",
      gtipCode: "3901.20.90.00.11",
      originCountry: "Türkiye",
      brand: "EGE POLİMER",
      packagingType: "25 kg PE Torba / 1250 kg BigBag",
      unit: "Ton",
      moq: 24,
      monthlyCapacity: 1200,
      annualCapacity: 14400,
      leadTimeDays: 14,
      sampleLeadTimeDays: 4,
      imageUrl: "/images/product-steel-rebar.png",
      hasTds: true,
      hasCoa: true,
      hasSds: true,
      status: "aktif",
      currentVersion: 1,
    })
    .onConflictDoNothing();

  await db
    .insert(purchaseOrders)
    .values({
      id: "po_e1",
      organizationId: org2,
      poNumber: "EXM-PO-2025-900101",
      productId: "prod_e1",
      productCode: "EP-HDPE-100B",
      productName: "HDPE PE100 Siyah Basınçlı Boru Granülü",
      lockedTechnicalSpec: "MFI 0.25 g/10dk, yoğunluk 0.959 g/cm³, 25 kg torba paletli.",
      quantity: 100,
      unit: "Ton",
      unitPurchasePrice: 1240,
      totalContractAmount: 124000,
      currency: "USD",
      incoterm: "FOB",
      paymentTerms: "%30 Avans, %70 Yükleme",
      productionStartDate: offsetDate(-5),
      productionEndDate: offsetDate(14),
      confirmedDeliveryDate: offsetDate(18),
      destinationCountry: "İspanya",
      destinationPort: "Valencia Limanı",
      sampleRequired: true,
      sampleApproved: true,
      status: "uretimde",
      progressPct: 35,
      currentStage: "%25 üretim",
      factoryId: "fac_e_aliaga",
      lineId: "line_e1",
    })
    .onConflictDoNothing();

  await db
    .insert(supplierInvoices)
    .values({
      id: "inv_e1",
      organizationId: org2,
      orderId: "po_e1",
      poNumber: "EXM-PO-2025-900101",
      invoiceNo: "EGE2025000000088",
      invoiceDate: offsetDate(-4),
      dueDate: offsetDate(10),
      amount: 37200,
      paidAmount: 0,
      currency: "USD",
      status: "inceleniyor",
      createdBy: "Serkan Aksoy",
    })
    .onConflictDoNothing();

  console.log("EXIMERA Manufacturer Portal seed başarıyla tamamlandı!");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed hatası:", err);
    process.exit(1);
  });
