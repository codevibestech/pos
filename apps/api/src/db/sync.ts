import type { SyncOperation } from "@pos/contracts";
import { eq, sql } from "drizzle-orm";

import type { Tx } from "./client.ts";
import { syncCounters, syncLog } from "./schema/sync.ts";

export interface SyncEntry {
  businessId: string;
  entity: string;
  entityId: string;
  op: SyncOperation;
  version?: number;
  payload?: unknown;
  deviceId?: string | null;
}

/**
 * Append one change to the business's feed, taking the next sequence number
 * from its counter row.
 *
 * Call this inside the same transaction as the write it describes. If the write
 * commits and this does not, the change exists for one device and no other.
 */
export async function appendSyncLog(tx: Tx, entry: SyncEntry): Promise<number> {
  const [counter] = await tx
    .update(syncCounters)
    .set({ seq: sql`${syncCounters.seq} + 1` })
    .where(eq(syncCounters.businessId, entry.businessId))
    .returning({ seq: syncCounters.seq });

  if (!counter) {
    // A business with no counter row would silently stop syncing, so this is
    // a hard failure rather than a lazy insert.
    throw new Error(`no sync_counters row for business ${entry.businessId}`);
  }

  await tx.insert(syncLog).values({
    businessId: entry.businessId,
    seq: counter.seq,
    entity: entry.entity,
    entityId: entry.entityId,
    op: entry.op,
    version: entry.version ?? 1,
    payload: entry.payload ?? null,
    deviceId: entry.deviceId ?? null,
  });

  return counter.seq;
}
