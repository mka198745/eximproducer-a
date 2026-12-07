import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { rfqs, supplierQuotes } from "@/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { daysUntil } from "@/lib/manufacturer-db/adapter";

// Closed-loop assigned RFQs only — NO open marketplace pool, NO end-buyer identity!
export async function GET(req: NextRequest) {
  const guard = await requireAuth(req, "rfq:read");
  if ("error" in guard) return guard.error;
  const orgId = guard.auth.organizationId;

  const [rows, myQuotes] = await Promise.all([
    db.select().from(rfqs).where(eq(rfqs.organizationId, orgId)).orderBy(desc(rfqs.createdAt)),
    db.select().from(supplierQuotes).where(eq(supplierQuotes.organizationId, orgId)),
  ]);

  const quoteByRfq = new Map(myQuotes.map((q) => [q.rfqId, q]));

  return NextResponse.json({
    rfqs: rows.map((r) => ({
      ...r,
      daysToDeadline: daysUntil(r.quoteDeadline),
      myQuote: quoteByRfq.get(r.id) ?? null,
    })),
  });
}
