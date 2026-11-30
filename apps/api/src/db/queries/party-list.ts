import { sql } from "drizzle-orm";
import type { ResolvedPartiesQuery } from "@pos/contracts";
import type { Tx } from "../client.ts";
import { partyBalancesQuery, safePaise } from "./party-balance.ts";

/** Filter/sort every matching party before LIMIT; no page-local financial totals. */
export async function readPartyList(
  tx: Tx,
  businessId: string,
  query: ResolvedPartiesQuery,
  date: string,
) {
  const search = query.search ? `%${query.search.replace(/[!%_]/g, "!$&")}%` : undefined;
  const needsBalance =
    query.includeBalance === "true" || !!query.balanceDirection || query.sortBy === "balance";
  const data = sql`WITH balances AS (${needsBalance ? partyBalancesQuery(businessId, date) : sql`SELECT NULL::uuid AS party_id, 0::numeric AS balance WHERE false`}), selected AS (
    SELECT p.*, COALESCE(b.balance, 0) AS balance FROM parties p
    LEFT JOIN balances b ON b.party_id=p.id
    WHERE p.business_id=${businessId}::uuid
      ${query.includeArchived === "true" ? sql`` : sql`AND p.deleted_at IS NULL`}
      ${query.type ? sql`AND p.type=${query.type}` : sql``}
      ${query.categoryId ? sql`AND p.category_id=${query.categoryId}::uuid` : sql``}
      ${search ? sql`AND (p.name ILIKE ${search} ESCAPE '!' OR p.phone ILIKE ${search} ESCAPE '!')` : sql``}
      ${query.balanceDirection === "collect" ? sql`AND COALESCE(b.balance,0)>0` : query.balanceDirection === "pay" ? sql`AND COALESCE(b.balance,0)<0` : query.balanceDirection === "settled" ? sql`AND COALESCE(b.balance,0)=0` : sql``}
  )`;
  const sort =
    query.sortBy === "balance"
      ? sql`selected.balance`
      : query.sortBy === "createdAt"
        ? sql`created_at`
        : sql`lower(name)`;
  const direction = query.sortOrder === "desc" ? sql`DESC` : sql`ASC`;
  const totals = await tx.execute(sql`${data} SELECT COUNT(*)::text AS count FROM selected`);
  const rows = await tx.execute<{
    id: string;
    businessId: string;
    name: string;
    type: string;
    phone: string | null;
    categoryId: string | null;
    version: number;
    createdAt: string | Date;
    updatedAt: string | Date;
    deletedAt: string | Date | null;
    balance: string;
  }>(sql`${data}
    SELECT id, business_id AS "businessId", name, type, phone, category_id AS "categoryId", version,
      created_at AS "createdAt", updated_at AS "updatedAt", deleted_at AS "deletedAt", balance::text AS balance
    FROM selected ORDER BY ${sort} ${direction}, id ASC
    LIMIT ${query.perPage} OFFSET ${(query.page - 1) * query.perPage}`);
  return {
    totalCount: Number(totals.rows[0]!.count),
    parties: rows.rows.map((row) => ({
      id: row.id,
      businessId: row.businessId,
      name: row.name,
      type: row.type,
      phone: row.phone,
      categoryId: row.categoryId,
      version: row.version,
      createdAt: new Date(row.createdAt).toISOString(),
      updatedAt: new Date(row.updatedAt).toISOString(),
      archivedAt: row.deletedAt === null ? null : new Date(row.deletedAt).toISOString(),
      ...(query.includeBalance === "true" ? { balancePaise: safePaise(row.balance) } : {}),
    })),
    page: query.page,
    perPage: query.perPage,
  };
}

export async function readPartySummaryBalances(tx: Tx, businessId: string, date: string) {
  const result = await tx.execute(sql`WITH balances AS (${partyBalancesQuery(businessId, date)})
    SELECT COUNT(*)::text AS count,
      COALESCE(SUM(GREATEST(0, COALESCE(b.balance,0))),0)::text AS collect,
      COALESCE(SUM(GREATEST(0, -COALESCE(b.balance,0))),0)::text AS pay
    FROM parties p LEFT JOIN balances b ON b.party_id=p.id
    WHERE p.business_id=${businessId}::uuid AND p.deleted_at IS NULL`);
  const row = result.rows[0]!;
  return {
    totalParties: Number(row.count),
    toCollectPaise: safePaise(row.collect),
    toPayPaise: safePaise(row.pay),
  };
}
