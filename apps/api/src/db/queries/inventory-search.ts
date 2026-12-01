import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { inventorySearchQuerySchema } from "@pos/contracts";
import type { z } from "zod";
import type { Tx } from "../client.ts";
import { items, itemCategories } from "../schema/items.ts";
import { stockMovements } from "../schema/ledger.ts";

type Query = z.output<typeof inventorySearchQuerySchema>;

// Keep the outer item columns qualified inside the movement subquery.
const stock = sql`coalesce((select sum(m.qty_milli) from ${stockMovements} m
  where m.business_id = items.business_id and m.item_id = items.id), 0)`;
const low = sql`(${items.lowStockAtMilli} is not null and ${stock} <= ${items.lowStockAtMilli})`;

function matchesText(search: string) {
  const pattern = `%${search.replace(/[!%_]/g, "!$&")}%`;
  return sql`(
    ${items.name} ilike ${pattern} escape '!' or
    ${items.sku} ilike ${pattern} escape '!' or
    ${items.hsn} ilike ${pattern} escape '!' or
    exists (select 1 from ${itemCategories} c
      where c.business_id = ${items.businessId} and c.id = ${items.categoryId}
        and c.name ilike ${pattern} escape '!') or
    exists (select 1 from jsonb_array_elements(coalesce(${items.tracking}->'batches', '[]'::jsonb)) b
      where b->>'archivedAt' is null and b->>'number' ilike ${pattern} escape '!') or
    exists (select 1 from jsonb_array_elements(coalesce(${items.tracking}->'serials', '[]'::jsonb)) s
      where s->>'number' ilike ${pattern} escape '!') or
    exists (select 1 from jsonb_array_elements(${items.customFields}) f
      where f->>'value' ilike ${pattern} escape '!')
  )`;
}

export async function readInventorySearch(tx: Tx, businessId: string, query: Query) {
  const tenant = eq(items.businessId, businessId);
  const active = and(tenant, isNull(items.deletedAt));
  const statusFilter = {
    active: isNull(items.deletedAt),
    archived: isNotNull(items.deletedAt),
    all: undefined,
  }[query.status ?? "active"];
  const where = and(
    tenant,
    statusFilter,
    query.search ? matchesText(query.search) : undefined,
    query.itemId ? eq(items.id, query.itemId) : undefined,
    query.sku ? sql`lower(${items.sku}) = lower(${query.sku})` : undefined,
    query.categoryId ? eq(items.categoryId, query.categoryId) : undefined,
    query.type ? eq(items.type, query.type) : undefined,
    query.lowStock === undefined ? undefined : sql`${low} = ${query.lowStock === "true"}`,
  );
  const order = query.sortOrder === "asc" ? asc : desc;
  const sort = query.sortBy === "name" ? sql`lower(${items.name})` : sql`${items.createdAt}`;
  // Limit the matching IDs before loading stock for ordinary name/date pages.
  // Stock sorting uses the numeric aggregate across all matches before paging.
  const page = tx
    .select({
      id: items.id,
      sortKey: (query.sortBy === "stock" ? stock : sort).as("sort_key"),
    })
    .from(items)
    .where(where)
    .orderBy(order(sql.identifier("sort_key")), asc(items.id))
    .limit(query.perPage)
    .offset((query.page - 1) * query.perPage)
    .as("item_page");
  const rows = await tx
    .select({
      item: items,
      quantity:
        query.sortBy === "stock" ? sql<string>`${page.sortKey}::text` : sql<string>`${stock}::text`,
    })
    .from(page)
    .innerJoin(items, eq(items.id, page.id))
    .orderBy(order(sql`item_page.sort_key`), asc(items.id));
  const [count] = await tx
    .select({ count: sql<string>`count(*)::text` })
    .from(items)
    .where(where);
  if (query.includeSummary !== "true") return { rows, totalCount: Number(count!.count) };

  const [lowCount] = await tx
    .select({ count: sql<string>`count(*)::text` })
    .from(items)
    .where(and(active, low));
  const categories = await tx
    .select({
      categoryId: items.categoryId,
      count: sql<string>`count(*)::text`,
    })
    .from(items)
    .where(active)
    .groupBy(items.categoryId);

  return {
    rows,
    totalCount: Number(count!.count),
    summary: {
      lowStockCount: Number(lowCount!.count),
      categoryCounts: categories.flatMap(({ categoryId, count }) =>
        categoryId ? [{ categoryId, itemCount: Number(count) }] : [],
      ),
    },
  };
}
