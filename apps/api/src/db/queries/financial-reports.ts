import { safePaise } from "./party-balance.ts";
import { transactionDocuments } from "./invoice-revisions.ts";
import { sql, type SQL } from "drizzle-orm";
import { AGEING_BUCKETS } from "@pos/domain";
import type { FinancialReportQuery } from "@pos/contracts";
import type { Tx } from "../client.ts";

type Filters = FinancialReportQuery & {
  asOfDate: string;
  direction: "receivable" | "payable";
  page: number;
  perPage: number;
};

/** Effective-date settlement avoids applying a future payment to a past report. */
function reportData(businessId: string, query: Filters) {
  const { asOfDate, partyId, categoryId, direction } = query;
  const partyFilter = partyId ? sql`AND t.party_id = ${partyId}::uuid` : sql``;
  const categoryFilter = categoryId ? sql`AND p.category_id = ${categoryId}::uuid` : sql``;
  const invoiceKind = direction === "receivable" ? "sale" : "purchase";
  const paymentKind = direction === "receivable" ? "payment-in" : "payment-out";
  return sql`
    WITH documents AS (${transactionDocuments(businessId, asOfDate)}), active AS (
      SELECT t.*, p.name AS party_name
      FROM documents t
      JOIN parties p ON p.business_id = t.business_id AND p.id = t.party_id
      LEFT JOIN transaction_cancellations c ON c.business_id = t.business_id AND c.transaction_id = t.id AND c.date <= ${asOfDate}::date
      WHERE t.business_id = ${businessId}::uuid AND t.date <= ${asOfDate}::date AND c.id IS NULL
        ${partyFilter} ${categoryFilter}
    ), allocated AS (
      SELECT a.transaction_id, SUM(a.amount_paise) AS amount
      FROM payment_allocations a
      JOIN active payment ON payment.id = a.payment_id AND payment.kind = ${paymentKind}
      JOIN active invoice ON invoice.id = a.transaction_id AND invoice.kind = ${invoiceKind}
      WHERE a.business_id = ${businessId}::uuid
        AND COALESCE(a.date, (a.created_at AT TIME ZONE 'Asia/Kolkata')::date) <= ${asOfDate}::date
      GROUP BY a.transaction_id
    ), returned AS (
      SELECT source_id, SUM((document->'totals'->>'totalPaise')::numeric) AS amount
      FROM active WHERE kind IN ('sales-return', 'purchase-return') GROUP BY source_id
    ), amounts AS (
      SELECT t.id, t.party_id, t.party_name, t.number, t.date,
        (t.document->>'dueDate')::date AS due_date,
        (t.document->'totals'->>'totalPaise')::numeric AS total,
        COALESCE((SELECT SUM((part->>'amountPaise')::numeric) FROM jsonb_array_elements(t.document->'payments') part), 0) AS initial_paid,
        COALESCE(a.amount, 0) AS allocated, COALESCE(r.amount, 0) AS returned
      FROM active t LEFT JOIN allocated a ON a.transaction_id = t.id LEFT JOIN returned r ON r.source_id = t.id
      WHERE t.kind = ${invoiceKind}
    ), invoices AS (
      SELECT *, GREATEST(0, total - initial_paid - allocated - returned) AS outstanding,
        ${asOfDate}::date - due_date AS days_past_due FROM amounts
    ), pending AS (SELECT * FROM invoices WHERE outstanding > 0)
  `;
}
function bucketColumns(): SQL {
  return sql.join(
    AGEING_BUCKETS.map((bucket) => {
      let condition: SQL = sql`days_past_due IS NULL`;
      if (bucket.id !== "undated") {
        const minimum =
          bucket.minDays === null ? sql`TRUE` : sql`days_past_due >= ${bucket.minDays}`;
        const maximum =
          bucket.maxDays === null ? sql`TRUE` : sql`days_past_due <= ${bucket.maxDays}`;
        condition = sql`days_past_due IS NOT NULL AND ${minimum} AND ${maximum}`;
      }
      // IDs come exclusively from the shared constant catalog.
      return sql`COALESCE(SUM(outstanding) FILTER (WHERE ${condition}), 0)::text AS ${sql.identifier(bucket.id)}`;
    }),
    sql`, `,
  );
}
function buckets(row: Record<string, unknown>) {
  return Object.fromEntries(AGEING_BUCKETS.map((bucket) => [bucket.id, Number(row[bucket.id])]));
}
export async function financialReport(tx: Tx, businessId: string, query: Filters, ageing: boolean) {
  const data = reportData(businessId, query);
  const summaryResult = await tx.execute(sql`${data}
    SELECT COUNT(*)::int AS invoice_count, COUNT(DISTINCT party_id)::int AS party_count,
      COALESCE(SUM(outstanding), 0)::text AS total,
      COALESCE(SUM(outstanding) FILTER (WHERE days_past_due > 0), 0)::text AS overdue, ${bucketColumns()}
    FROM pending
  `);
  const unallocated = await tx.execute(sql`${data}
    SELECT COALESCE(SUM(GREATEST(0, (payment.document->'totals'->>'totalPaise')::numeric -
      COALESCE((SELECT SUM(a.amount_paise) FROM payment_allocations a JOIN active invoice ON invoice.id = a.transaction_id
        WHERE a.business_id = ${businessId}::uuid AND a.payment_id = payment.id
          AND COALESCE(a.date, (a.created_at AT TIME ZONE 'Asia/Kolkata')::date) <= ${query.asOfDate}::date), 0))), 0)::text AS amount
    FROM active payment WHERE payment.kind = ${query.direction === "receivable" ? "payment-in" : "payment-out"}
  `);
  const row = summaryResult.rows[0] as Record<string, unknown>;
  const summary = {
    invoiceCount: Number(row.invoice_count),
    partyCount: Number(row.party_count),
    totalOutstandingPaise: Number(row.total),
    overduePaise: Number(row.overdue),
    buckets: buckets(row),
    unallocatedPaymentPaise: Number((unallocated.rows[0] as { amount: string }).amount),
  };
  const metadata = {
    scope: "posted-invoices" as const,
    asOfDate: query.asOfDate,
    direction: query.direction,
    page: query.page,
    perPage: query.perPage,
    totalCount: ageing ? summary.partyCount : summary.invoiceCount,
    summary,
  };
  if (ageing) {
    const result = await tx.execute(sql`${data}
      SELECT party_id, party_name, COUNT(*)::int AS invoice_count, SUM(outstanding)::text AS total, ${bucketColumns()}
      FROM pending GROUP BY party_id, party_name ORDER BY lower(party_name), party_id
      LIMIT ${query.perPage} OFFSET ${(query.page - 1) * query.perPage}
    `);
    return {
      ...metadata,
      parties: result.rows.map((value) => {
        const party = value as Record<string, unknown>;
        return {
          partyId: party.party_id,
          partyName: party.party_name,
          invoiceCount: Number(party.invoice_count),
          totalOutstandingPaise: Number(party.total),
          buckets: buckets(party),
        };
      }),
    };
  }
  const result = await tx.execute(sql`${data}
    SELECT id, party_id, party_name, number, date::text, due_date::text, days_past_due,
      total::text, initial_paid::text, allocated::text, returned::text, outstanding::text
    FROM pending ORDER BY due_date ASC NULLS LAST, date, id
    LIMIT ${query.perPage} OFFSET ${(query.page - 1) * query.perPage}
  `);
  return {
    ...metadata,
    invoices: result.rows.map((value) => {
      const invoice = value as Record<string, unknown>;
      return {
        transactionId: invoice.id,
        partyId: invoice.party_id,
        partyName: invoice.party_name,
        number: invoice.number,
        date: invoice.date,
        dueDate: invoice.due_date,
        daysPastDue: invoice.days_past_due,
        totalPaise: Number(invoice.total),
        initialPaidPaise: Number(invoice.initial_paid),
        allocatedPaise: Number(invoice.allocated),
        returnedPaise: Number(invoice.returned),
        outstandingPaise: Number(invoice.outstanding),
      };
    }),
  };
}

/** Preserve chronological dependency dates when cancelling financial sources. */
export async function latestSettlementDate(
  tx: Tx,
  businessId: string,
  id: string,
): Promise<string | null> {
  const result = await tx.execute(sql`
    SELECT MAX(date)::text AS date FROM (
      SELECT effective_date AS date FROM invoice_revisions WHERE business_id=${businessId}::uuid AND transaction_id=${id}::uuid
      UNION ALL
      SELECT COALESCE(a.date, (a.created_at AT TIME ZONE 'Asia/Kolkata')::date) AS date FROM payment_allocations a
      WHERE a.business_id = ${businessId}::uuid AND (a.transaction_id = ${id}::uuid OR a.payment_id = ${id}::uuid)
      UNION ALL
      SELECT GREATEST(t.date, c.date) FROM posted_transactions t
      LEFT JOIN transaction_cancellations c ON c.business_id = t.business_id AND c.transaction_id = t.id
      WHERE t.business_id = ${businessId}::uuid AND t.source_id = ${id}::uuid
      UNION ALL
      SELECT c.date FROM payment_allocations a JOIN transaction_cancellations c ON c.business_id = a.business_id AND c.transaction_id = a.payment_id
      WHERE a.business_id = ${businessId}::uuid AND a.transaction_id = ${id}::uuid
    ) dependencies
  `);
  return (result.rows[0] as { date: string | null }).date;
}

/** Same dated settlement rules as outstanding, restricted to currently active parties. */
export async function readPartyOverdueTotals(tx: Tx, businessId: string, asOfDate: string) {
  const amounts: number[] = [];
  for (const direction of ["receivable", "payable"] as const) {
    const data = reportData(businessId, { asOfDate, direction, page: 1, perPage: 1 });
    const result = await tx.execute(sql`${data}
      SELECT COALESCE(SUM(outstanding),0)::text AS amount FROM pending i
      JOIN parties p ON p.business_id=${businessId}::uuid AND p.id=i.party_id
      WHERE p.deleted_at IS NULL AND i.days_past_due>0`);
    amounts.push(safePaise(result.rows[0]!.amount));
  }
  return { overdueReceivablePaise: amounts[0]!, overduePayablePaise: amounts[1]! };
}
