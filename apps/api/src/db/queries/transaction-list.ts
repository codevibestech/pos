import { transactionDocuments } from "./invoice-revisions.ts";
import { sql } from "drizzle-orm";
import {
  transactionsQuerySchema,
  transactionListSummarySchema,
  type TransactionsQuery,
  type PostedTransaction,
} from "@pos/contracts";
import type { Tx } from "../client.ts";

/** Current settlement mirrors transaction detail; date filters select documents,
 * never discard their later payments or returns. No derived values are stored. */
export async function readTransactionList(
  tx: Tx,
  businessId: string,
  input: TransactionsQuery,
  today: string,
) {
  const query = transactionsQuerySchema.parse(input);
  const search = query.search ? `%${query.search.replace(/[\\%_]/g, "\\$&")}%` : undefined;
  const data = sql`
    WITH documents AS (${transactionDocuments(businessId)}), selected AS (
      SELECT t.*, c.id AS cancellation_id,
        COALESCE(t.document->>'partyNameSnapshot', '') AS party_name,
        (t.document->'totals'->>'totalPaise')::numeric AS total,
        (t.document->>'dueDate')::date AS due_date
      FROM documents t
      LEFT JOIN transaction_cancellations c
        ON c.business_id = t.business_id AND c.transaction_id = t.id
      WHERE t.business_id = ${businessId}::uuid
        ${query.partyId ? sql`AND t.party_id = ${query.partyId}::uuid` : sql``}
        ${query.kind ? sql`AND t.kind = ${query.kind}` : sql``}
        ${query.startDate ? sql`AND t.date >= ${query.startDate}::date` : sql``}
        ${query.endDate ? sql`AND t.date <= ${query.endDate}::date` : sql``}
        ${search ? sql`AND (t.number ILIKE ${search} ESCAPE '\\' OR t.document->>'partyNameSnapshot' ILIKE ${search} ESCAPE '\\')` : sql``}
    ), allocated AS (
      SELECT a.transaction_id, SUM(a.amount_paise) AS amount
      FROM payment_allocations a
      JOIN selected t ON t.id = a.transaction_id
      LEFT JOIN transaction_cancellations c
        ON c.business_id = a.business_id AND c.transaction_id = a.payment_id
      WHERE a.business_id = ${businessId}::uuid AND c.id IS NULL
      GROUP BY a.transaction_id
    ), returned AS (
      SELECT r.source_id, SUM((r.document->'totals'->>'totalPaise')::numeric) AS amount
      FROM posted_transactions r
      JOIN selected t ON t.id = r.source_id
      LEFT JOIN transaction_cancellations c
        ON c.business_id = r.business_id AND c.transaction_id = r.id
      WHERE r.business_id = ${businessId}::uuid AND c.id IS NULL
        AND r.kind IN ('sales-return', 'purchase-return')
      GROUP BY r.source_id
    ), settled AS (
      SELECT t.*, CASE WHEN t.cancellation_id IS NULL AND t.kind IN ('sale', 'purchase')
        THEN LEAST(t.total,
          COALESCE((SELECT SUM((p->>'amountPaise')::numeric)
            FROM jsonb_array_elements(t.document->'payments') p), 0)
          + COALESCE(a.amount, 0) + COALESCE(r.amount, 0))
        ELSE 0 END AS settled
      FROM selected t LEFT JOIN allocated a ON a.transaction_id = t.id
      LEFT JOIN returned r ON r.source_id = t.id
    ), balances AS (
      SELECT *, CASE WHEN cancellation_id IS NULL AND kind IN ('sale', 'purchase')
        THEN total - settled ELSE 0 END AS remaining FROM settled
    ), states AS (
      SELECT *, CASE WHEN cancellation_id IS NOT NULL THEN 'cancelled'
        WHEN kind NOT IN ('sale', 'purchase') THEN 'posted'
        WHEN remaining = 0 THEN 'paid' WHEN settled = 0 THEN 'unpaid'
        ELSE 'partial' END AS status,
        (cancellation_id IS NULL AND remaining > 0 AND COALESCE(due_date < ${today}::date, false)) AS overdue
      FROM balances
    ), matches AS (
      SELECT * FROM states WHERE true
        ${query.status ? sql`AND status = ${query.status}` : sql``}
        ${query.overdue ? sql`AND overdue = ${query.overdue === "true"}` : sql``}
    )
  `;
  // These identifiers/directions come only from the validated fixed catalog.
  const columns = {
    date: "date",
    number: "number",
    partyName: "party_name",
    totalPaise: "total",
    remainingPaise: "remaining",
    dueDate: "due_date",
  };
  const sort =
    query.sortBy === "partyName" || query.sortBy === "number"
      ? sql`lower(${sql.identifier(columns[query.sortBy])})`
      : sql`${sql.identifier(columns[query.sortBy])}`;
  const direction = query.sortDirection === "asc" ? sql`ASC` : sql`DESC`;
  const totals = await tx.execute(sql`${data}
    SELECT COUNT(*)::int AS count,
      COUNT(*) FILTER (WHERE cancellation_id IS NULL)::int AS active_count,
      COUNT(*) FILTER (WHERE cancellation_id IS NOT NULL)::int AS cancelled_count,
      COALESCE(SUM(total) FILTER (WHERE cancellation_id IS NULL), 0)::text AS total,
      COALESCE(SUM(total) FILTER (WHERE cancellation_id IS NOT NULL), 0)::text AS cancelled_total,
      COALESCE(SUM(settled), 0)::text AS settled,
      COALESCE(SUM(remaining), 0)::text AS remaining,
      COALESCE(SUM(remaining) FILTER (WHERE overdue), 0)::text AS overdue
    FROM matches`);
  const result = await tx.execute(sql`${data}
    SELECT document FROM matches
    ORDER BY ${sort} ${direction} NULLS LAST, id ASC
    LIMIT ${query.perPage} OFFSET ${(query.page - 1) * query.perPage}`);
  const row = totals.rows[0] as {
    count: number;
    active_count: number;
    cancelled_count: number;
    total: string;
    cancelled_total: string;
    settled: string;
    remaining: string;
    overdue: string;
  };
  return {
    rows: result.rows as { document: PostedTransaction }[],
    totalCount: row.count,
    summary: transactionListSummarySchema.parse({
      activeCount: row.active_count,
      cancelledCount: row.cancelled_count,
      totalPaise: Number(row.total),
      settledPaise: Number(row.settled),
      remainingPaise: Number(row.remaining),
      overduePaise: Number(row.overdue),
      cancelledTotalPaise: Number(row.cancelled_total),
    }),
  };
}
