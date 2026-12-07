import { sql } from "drizzle-orm";
import type { Tx } from "../client.ts";
import { localLedgerFactSchema } from '@pos/contracts';

/** Openings are separate immutable facts and are included exactly once. */
export function partyEntries(businessId: string, partyIds?: readonly string[]) {
  const ids = partyIds ? sql.join(partyIds.map(id => sql`${id}::uuid`), sql`, `) : undefined;
  return sql`
    SELECT id, party_id, as_of_date AS date, 'opening'::text AS kind, NULL::uuid AS reference_id,
      NULL::text AS note, amount_paise, created_at, 0 AS priority
    FROM party_opening_entries WHERE business_id = ${businessId} ${ids ? sql`AND party_id IN (${ids})` : sql``}
    UNION ALL
    SELECT l.id, l.party_id, COALESCE(r.effective_date, t.date, c.date, (l.created_at AT TIME ZONE 'Asia/Kolkata')::date),
      l.kind, l.ref_id, l.note, l.amount_paise, l.created_at, 1
    FROM ledger_entries l
    LEFT JOIN posted_transactions t ON t.business_id = l.business_id AND t.id = l.ref_id AND l.kind <> 'reversal'
    LEFT JOIN transaction_cancellations c ON c.business_id = l.business_id AND c.id = l.ref_id AND l.kind = 'reversal'
    LEFT JOIN invoice_revisions r ON r.business_id=l.business_id AND r.id=l.ref_id AND l.kind='invoice-edit'
    WHERE l.business_id = ${businessId} ${ids ? sql`AND l.party_id IN (${ids})` : sql``}
  `;
}
/** Reuse the ledger effective-date rules without loading all party IDs in JS. */
export function partyBalancesQuery(businessId: string, date: string) {
  return sql`SELECT party_id, SUM(amount_paise) AS balance
    FROM (${partyEntries(businessId)}) entries WHERE date <= ${date}::date GROUP BY party_id`;
}
export function safePaise(value: unknown): number {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount))
    throw new RangeError("Party balance exceeds safe integer paise");
  return amount;
}

/** Full original party facts for workspace hydration; no paging or derived balances. */
export async function readPartyFacts(tx: Tx, businessId: string) {
  const result = await tx.execute(sql`SELECT id, party_id, date::text, kind, reference_id, note, amount_paise::text, created_at, priority
    FROM (${partyEntries(businessId)}) facts WHERE party_id IS NOT NULL`);
  return result.rows.map(row => localLedgerFactSchema.parse({
    id: row.id, partyId: row.party_id, date: row.date, kind: row.kind, referenceId: row.reference_id, note: row.note,
    amountPaise: safePaise(row.amount_paise), createdAt: new Date(String(row.created_at)).toISOString(), source: row.priority === 0 ? 'party-opening' : 'ledger',
  }));
}
export async function readPartyBalances(
  tx: Tx,
  businessId: string,
  partyIds: readonly string[],
  date: string,
): Promise<Map<string, number>> {
  if (partyIds.length === 0) return new Map();

  const result = await tx.execute<{ party_id: string; balance: string }>(sql`
    WITH entries AS (${partyEntries(businessId, partyIds)})
    SELECT party_id, SUM(amount_paise)::text AS balance
    FROM entries
    WHERE date <= ${date}::date
    GROUP BY party_id
  `);
  return new Map(result.rows.map(row => [row.party_id, safePaise(row.balance)]));
}

export async function readPartyBalance(
  tx: Tx,
  businessId: string,
  partyId: string,
  date: string,
): Promise<number> {
  const balances = await readPartyBalances(tx, businessId, [partyId], date);
  return balances.get(partyId) ?? 0;
}
export async function readPartyLedger(
  tx: Tx,
  businessId: string,
  partyId: string,
  startDate: string,
  endDate: string,
  page: number,
  perPage: number,
) {
  const summary = await tx.execute(sql`
    WITH entries AS (${partyEntries(businessId, [partyId])})
    SELECT COALESCE(SUM(amount_paise) FILTER (WHERE date < ${startDate}::date), 0)::text AS opening,
      COALESCE(SUM(amount_paise), 0)::text AS closing,
      COUNT(*) FILTER (WHERE date >= ${startDate}::date)::int AS count
    FROM entries WHERE date <= ${endDate}::date
  `);
  const result = await tx.execute(sql`
    WITH entries AS (${partyEntries(businessId, [partyId])}), running AS (
      SELECT *, SUM(amount_paise) OVER (ORDER BY date, priority, created_at, id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)::text AS balance
      FROM entries WHERE date <= ${endDate}::date
    )
    SELECT id, date::text AS date, kind, reference_id, note, amount_paise::text AS amount, balance
    FROM running WHERE date >= ${startDate}::date ORDER BY date, priority, created_at, id
    LIMIT ${perPage} OFFSET ${(page - 1) * perPage}
  `);
  const totals = summary.rows[0] as { opening: string; closing: string; count: number };
  const entries = result.rows.map((row) => {
    const entry = row as {
      id: string;
      date: string;
      kind: string;
      reference_id: string | null;
      note: string | null;
      amount: string;
      balance: string;
    };
    return {
      id: entry.id,
      date: entry.date,
      kind: entry.kind,
      referenceId: entry.reference_id,
      note: entry.note,
      amountPaise: safePaise(entry.amount),
      runningBalancePaise: safePaise(entry.balance),
    };
  });
  return {
    partyId,
    startDate,
    endDate,
    openingBalancePaise: safePaise(totals.opening),
    closingBalancePaise: safePaise(totals.closing),
    entries,
    totalCount: totals.count,
    page,
    perPage,
  };
}
