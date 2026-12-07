import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import {
  auditLogs,
  factoryProductionLines,
  integrationEvents,
  integrationNonces,
  manufacturerDocuments,
  manufacturerFactories,
  manufacturerProfiles,
  migrationHistory,
  products,
  purchaseOrders,
  rfqs,
  supplierInvoices,
  supplierQuotes,
} from "@/db/schema";
import { getClientIp, requireAuth, writeAuditLog } from "@/lib/auth/session";
import { MANUFACTURER_DB_CONFIG } from "@/lib/manufacturer-db/adapter";
import {
  checkRateLimit,
  generateId,
  hashToken,
  signCorePayload,
  stripForbiddenCommercialFields,
  verifyCoreSignature,
} from "@/lib/security/crypto";
import { getSecuritySettings } from "@/lib/settings";
import { logSecurityEvent } from "@/lib/security/events";

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "integration:read");
  if ("error" in guard) return guard.error;
  const { auth } = guard;
  const orgId = auth.organizationId;

  // Export portable JSON backup of this manufacturer's isolated dataset (for SQLite/MySQL migration & backup policy)
  if (req.nextUrl.searchParams.get("export") === "backup") {
    const [profile, factories, lines, docs, prods, rfqRows, quotes, orders, invoices] =
      await Promise.all([
        db.select().from(manufacturerProfiles).where(eq(manufacturerProfiles.organizationId, orgId)),
        db.select().from(manufacturerFactories).where(eq(manufacturerFactories.organizationId, orgId)),
        db.select().from(factoryProductionLines).where(eq(factoryProductionLines.organizationId, orgId)),
        db.select().from(manufacturerDocuments).where(eq(manufacturerDocuments.organizationId, orgId)),
        db.select().from(products).where(eq(products.organizationId, orgId)),
        db.select().from(rfqs).where(eq(rfqs.organizationId, orgId)),
        db.select().from(supplierQuotes).where(eq(supplierQuotes.organizationId, orgId)),
        db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)),
        db.select().from(supplierInvoices).where(eq(supplierInvoices.organizationId, orgId)),
      ]);

    const backupPayload = {
      exportedAt: new Date().toISOString(),
      schemaVersion: "1.0.0",
      portal: "EXIMERA_MANUFACTURER_PORTAL",
      organizationCode: auth.organizationCode,
      targetCompatibility: ["sqlite:data/eximera-manufacturer.db", "mysql:8.0", "postgresql:16"],
      counts: {
        factories: factories.length,
        lines: lines.length,
        documents: docs.length,
        products: prods.length,
        rfqs: rfqRows.length,
        quotes: quotes.length,
        purchaseOrders: orders.length,
        invoices: invoices.length,
      },
      data: { profile, factories, lines, documents: docs, products: prods, rfqs: rfqRows, quotes, purchaseOrders: orders, invoices },
    };

    return new NextResponse(JSON.stringify(backupPayload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="eximera-mfg-backup-${auth.organizationCode}-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  }

  const [events, logs, migrations] = await Promise.all([
    db.select().from(integrationEvents).where(eq(integrationEvents.organizationId, orgId)).orderBy(desc(integrationEvents.transferredAt)).limit(30),
    db.select().from(auditLogs).where(eq(auditLogs.organizationId, orgId)).orderBy(desc(auditLogs.createdAt)).limit(40),
    db.select().from(migrationHistory).orderBy(desc(migrationHistory.appliedAt)),
  ]);

  return NextResponse.json({
    events,
    auditLogs: logs,
    migrations,
    dbConfig: MANUFACTURER_DB_CONFIG,
  });
}

// Handles BOTH:
// (A) External signed EXIMERA CORE inbound API calls (HMAC-SHA256 + timestamp + nonce + idempotency key)
// (B) Authenticated owner UI simulation ("simulate_core_rfq") & failed event retry ("retry_event")
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`integration:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    await logSecurityEvent({
      eventType: "RATE_LIMITED",
      severity: "warning",
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") ?? "",
      details: { scope: "integration", retryAfterSec: rl.retryAfterSec },
    });
    return NextResponse.json({ error: "Rate limit aşıldı." }, { status: 429 });
  }

  const sigHeader = req.headers.get("x-eximera-signature");
  const rawBody = await req.text();
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON." }, { status: 400 });
  }

  // Case A: Signed EXIMERA CORE inbound webhook
  if (sigHeader) {
    const ts = req.headers.get("x-eximera-timestamp") || "";
    const nonce = req.headers.get("x-eximera-nonce") || "";
    const idemKey = req.headers.get("idempotency-key") || String(body.idempotencyKey || "");
    const verification = verifyCoreSignature(ts, nonce, rawBody, sigHeader);
    if (!verification.valid) {
      await logSecurityEvent({
        eventType: "INVALID_SIGNATURE",
        severity: "critical",
        ipAddress: ip,
        userAgent: req.headers.get("user-agent") ?? "",
        details: { reason: verification.reason, timestamp: ts, nonceLength: nonce.length },
      });
      return NextResponse.json({ error: verification.reason, code: "INVALID_SIGNATURE" }, { status: 401 });
    }

    // Replay koruması: imza geçerli olsa bile aynı nonce ikinci kez kullanılamaz.
    const now = new Date();
    const settings = await getSecuritySettings(null);
    const nonceTtlSeconds = Number(settings.integration_nonce_ttl_seconds ?? 600);
    const nonceHash = hashToken(`${nonce}:${ts}`);

    await db
      .delete(integrationNonces)
      .where(lt(integrationNonces.expiresAt, now))
      .catch(() => undefined);

    const [replay] = await db
      .select({ id: integrationNonces.id })
      .from(integrationNonces)
      .where(eq(integrationNonces.nonceHash, nonceHash))
      .limit(1);

    if (replay) {
      await logSecurityEvent({
        eventType: "NONCE_REPLAY",
        severity: "critical",
        ipAddress: ip,
        userAgent: req.headers.get("user-agent") ?? "",
        details: { timestamp: ts, nonce: `${nonce.slice(0, 6)}…` },
      });
      return NextResponse.json(
        { error: "Bu istek daha önce işlendi (nonce tekrarı).", code: "NONCE_REPLAY" },
        { status: 409 }
      );
    }

    await db.insert(integrationNonces).values({
      id: generateId("inonce"),
      nonceHash,
      systemCode: "EXIMERA_CORE",
      usedAt: now,
      expiresAt: new Date(now.getTime() + nonceTtlSeconds * 1000),
    });
    if (!idemKey) {
      return NextResponse.json({ error: "Idempotency-Key başlığı zorunludur." }, { status: 400 });
    }
    const dup = await db
      .select({ id: integrationEvents.id })
      .from(integrationEvents)
      .where(eq(integrationEvents.idempotencyKey, idemKey))
      .limit(1);
    if (dup.length > 0) {
      return NextResponse.json({ ok: true, duplicate: true, message: "Bu işlem idempotency kaydına göre daha önce işlendi." });
    }

    const { sanitized, stripped } = stripForbiddenCommercialFields(body);
    const orgId = String(sanitized.organizationId || "");
    const eventId = generateId("ie");
    await db.insert(integrationEvents).values({
      id: eventId,
      organizationId: orgId || null,
      sourceSystem: "EXIMERA_CORE",
      targetSystem: "MANUFACTURER_PORTAL",
      eventType: String(sanitized.eventType || "CORE_SYNC"),
      orderReference: String(sanitized.orderReference || ""),
      idempotencyKey: idemKey,
      payloadVersion: String(sanitized.version || "1.0"),
      status: "basarili",
      strippedSensitiveFields: stripped,
      payloadSummary: sanitized,
    });
    return NextResponse.json({ ok: true, eventId, strippedSensitiveFields: stripped });
  }

  // Case B: Authenticated Portal Owner actions
  const guard = await requireAuth(req, "integration:write");
  if ("error" in guard) return guard.error;
  const { auth } = guard;

  if (body.action === "retry_event") {
    const eventId = String(body.eventId || "");
    const [ev] = await db
      .select()
      .from(integrationEvents)
      .where(and(eq(integrationEvents.id, eventId), eq(integrationEvents.organizationId, auth.organizationId)))
      .limit(1);
    if (!ev) return NextResponse.json({ error: "Entegrasyon kaydı bulunamadı." }, { status: 404 });

    await db
      .update(integrationEvents)
      .set({
        status: "basarili",
        retryCount: ev.retryCount + 1,
        errorMessage: null,
        transferredAt: new Date(),
      })
      .where(eq(integrationEvents.id, ev.id));

    return NextResponse.json({ ok: true, retryCount: ev.retryCount + 1 });
  }

  if (body.action === "simulate_core_sync") {
    const idemKey = String(body.idempotencyKey || `idem-sim-${Date.now()}`);
    const dup = await db
      .select({ id: integrationEvents.id })
      .from(integrationEvents)
      .where(eq(integrationEvents.idempotencyKey, idemKey))
      .limit(1);
    if (dup.length > 0) {
      return NextResponse.json({
        ok: true,
        duplicate: true,
        message: "Idempotency koruması çalıştı: Aynı anahtarla gönderilen güncelleme ikinci kez işlenmedi.",
      });
    }

    // Raw payload from EXIMERA CORE deliberately containing forbidden buyer & margin fields to prove filter!
    const rawCorePayload = {
      eventType: "RFQ_ASSIGNED",
      rfqCode: `EXM-RFQ-${new Date().getUTCFullYear()}-${Math.floor(5000 + Math.random() * 4000)}`,
      productName: "Elektro Galvanizli Bağlama Teli 1.60 mm",
      quantity: 85,
      unit: "Ton",
      destinationCountry: "Fransa",
      destinationPort: "Marsilya Limanı",
      requestedIncoterm: "FOB",
      // Forbidden fields that MUST be stripped before hitting DB!
      buyerName: "GİZLİ ALICI FİRMA SAS (FİLTRELENECEK)",
      buyerAddress: "Paris, France",
      buyerEmail: "procurement@hidden-buyer.example",
      eximeraSalesPrice: 1290,
      eximeraMargin: 195,
      otherSupplierQuotes: [{ supplier: "Rakip A", price: 1040 }],
    };

    const ts = String(Date.now());
    const nonce = generateId("nc");
    const serialized = JSON.stringify(rawCorePayload);
    const sig = signCorePayload(ts, nonce, serialized);
    const check = verifyCoreSignature(ts, nonce, serialized, sig);
    if (!check.valid) {
      return NextResponse.json({ error: check.reason }, { status: 401 });
    }

    const { sanitized, stripped } = stripForbiddenCommercialFields(rawCorePayload);

    const rfqId = generateId("rfq");
    const deadline = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const targetDate = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);

    await db.insert(rfqs).values({
      id: rfqId,
      organizationId: auth.organizationId,
      rfqCode: String(sanitized.rfqCode),
      externalCoreRef: `CORE-${Date.now()}`,
      productName: String(sanitized.productName),
      categoryNameTr: "Galvanizli Tel",
      technicalSpec: "EN 10244-2 elektro galvaniz, 1.60 mm ±0.03 mm, 25 kg rulo, EXIMERA CORE API senkronizasyonu.",
      hsCode: "7217.20",
      quantity: 85,
      unit: "Ton",
      destinationCountry: "Fransa",
      destinationPort: "Marsilya Limanı",
      requestedIncoterm: "FOB",
      targetDeliveryDate: targetDate,
      packagingRequirement: "ISPM-15 palet, EXIMERA QR etiket.",
      qualityRequirement: "İç AQL 1.5 + EN 10204 3.1 MTC.",
      certificateRequirements: ["ISO 9001:2015", "ATR"],
      quoteDeadline: deadline,
      status: "bekliyor",
    });

    await db.insert(integrationEvents).values({
      id: generateId("ie"),
      organizationId: auth.organizationId,
      sourceSystem: "EXIMERA_CORE",
      targetSystem: "MANUFACTURER_PORTAL",
      eventType: "RFQ_ASSIGNED",
      orderReference: String(sanitized.rfqCode),
      idempotencyKey: idemKey,
      payloadVersion: "1.0",
      status: "basarili",
      strippedSensitiveFields: stripped,
      payloadSummary: sanitized,
    });

    await writeAuditLog({
      organizationId: auth.organizationId,
      userId: auth.userId,
      userEmail: auth.email,
      roleCode: auth.roleCode,
      action: "CORE_SYNC_SIMULATED",
      entityType: "integration_event",
      entityId: String(sanitized.rfqCode),
      ipAddress: ip,
      details: { strippedCount: stripped.length, hmacVerified: true, idempotencyKey: idemKey },
    });

    return NextResponse.json({
      ok: true,
      rfqCode: sanitized.rfqCode,
      hmacVerified: true,
      idempotencyKey: idemKey,
      strippedSensitiveFields: stripped,
      savedSummary: sanitized,
    });
  }

  return NextResponse.json({ error: "Desteklenmeyen entegrasyon aksiyonu." }, { status: 400 });
}
