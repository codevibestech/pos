import { sql } from "drizzle-orm";
import { db, type Tx } from "./client.ts";

/**
 * Runs `fn` in a transaction with the tenant set, so Row-Level Security scopes
 * every query inside it to one business.
 *
 * Use `tx` for every query in the callback. Using `db` instead takes a
 * different pooled connection with no tenant set — with RLS enabled that
 * returns zero rows, which is a visible bug rather than a data leak. That is
 * the whole design: fail closed, not open.
 *
 * SET LOCAL cannot take bind parameters, so this uses set_config(..., true),
 * which is transaction-scoped and parameterised. Never interpolate businessId
 * into SQL text — that would put injection directly in the tenancy layer.
 */
export function withTenant<T>(
  businessId: string,
  fn: (tx: Tx) => Promise<T>,
  config?: Parameters<typeof db.transaction>[1],
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.business_id', ${businessId}, true)`);
    return fn(tx);
  }, config);
}
