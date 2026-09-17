import { and, asc, eq, gt } from "drizzle-orm";

import { syncLog } from "../../db/schema/sync.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";

export const MAX_PULL = 500;

export interface PullResult {
  changes: (typeof syncLog.$inferSelect)[];
  nextSeq: number;
  hasMore: boolean;
}

/**
 * Deliver everything after the client's cursor, oldest first.
 *
 * Correctness here rests on sync_log.seq being handed out from the per-business
 * counter row rather than a sequence — otherwise a row can commit with a seq
 * lower than one already delivered, and that change is lost forever. See
 * db/schema/sync.ts.
 */
export function pull(ctx: RequestContext, since: number, limit: number): Promise<PullResult> {
  const take = Math.min(limit, MAX_PULL);

  return withTenant(ctx.businessId, async (tx) => {
    const rows = await tx
      .select()
      .from(syncLog)
      .where(and(eq(syncLog.businessId, ctx.businessId), gt(syncLog.seq, since)))
      .orderBy(asc(syncLog.seq))
      .limit(take + 1); // one extra row tells us whether more remain

    const hasMore = rows.length > take;
    const changes = hasMore ? rows.slice(0, take) : rows;

    return {
      changes,
      nextSeq: changes.at(-1)?.seq ?? since,
      hasMore,
    };
  });
}
