import { sql } from "drizzle-orm";
import type { Tx } from "../client.ts";

/** Current or effective-date snapshots, shared by invoice lists and financial reports. */
export function transactionDocuments(businessId: string, asOfDate?: string) {
  return sql`SELECT t.id, t.business_id, t.party_id, t.kind, t.number, t.date,
    t.source_id, t.created_at, COALESCE(r.document,t.document) AS document
    FROM posted_transactions t
    LEFT JOIN LATERAL (SELECT document FROM invoice_revisions r
      WHERE r.business_id=t.business_id AND r.transaction_id=t.id
      ${asOfDate ? sql`AND r.effective_date <= ${asOfDate}::date` : sql``}
      ORDER BY r.version DESC LIMIT 1) r ON true
    WHERE t.business_id=${businessId}::uuid`;
}
export async function currentTransaction(tx: Tx, businessId: string, id: string) {
  const result = await tx.execute(sql`WITH documents AS (${transactionDocuments(businessId)})
    SELECT document FROM documents WHERE id=${id}::uuid`);
  return result.rows[0]?.document;
}
export async function latestRevisionDate(tx: Tx, businessId: string, id: string) {
  const result = await tx.execute(sql`SELECT MAX(effective_date)::text AS date
    FROM invoice_revisions WHERE business_id=${businessId}::uuid AND transaction_id=${id}::uuid`);
  return (result.rows[0] as { date: string | null }).date;
}

export async function revisionHistoryRows(
  tx: Tx,
  businessId: string,
  id: string,
  query: { page: number; perPage: number },
) {
  return await tx.execute(sql`SELECT * FROM (
      SELECT t.id,1 AS version,t.date::text AS effective_date,'Created'::text AS reason,
        t.document->>'createdByUserId' AS actor_id,t.document->>'createdAt' AS created_at,t.document
      FROM posted_transactions t WHERE t.business_id=${businessId}::uuid AND t.id=${id}::uuid
      UNION ALL SELECT r.id,r.version,r.effective_date::text,r.reason,r.actor_id::text,r.created_at::text,r.document
      FROM invoice_revisions r WHERE r.business_id=${businessId}::uuid AND r.transaction_id=${id}::uuid
    ) history ORDER BY version DESC LIMIT ${query.perPage} OFFSET ${(query.page - 1) * query.perPage}`);
}
