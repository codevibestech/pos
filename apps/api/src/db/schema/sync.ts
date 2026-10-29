import type { SyncOperation } from "@pos/contracts";
import { bigint, index, integer, jsonb, pgTable, uuid, varchar } from "drizzle-orm/pg-core";
import { businessId, createdAt, id } from "./_shared.ts";

/**
 * The change feed. Clients pull `where seq > cursor order by seq`.
 *
 * Every write to business data appends a row here IN THE SAME TRANSACTION.
 * A write path that skips this is invisible to every other device.
 */
export const syncLog = pgTable(
  "sync_log",
  {
    businessId: businessId(),
    /**
     * Monotonic per business — NOT a bigserial. See syncCounters below.
     */
    seq: bigint("seq", { mode: "number" }).notNull(),
    entity: varchar("entity", { length: 32 }).notNull(),
    entityId: uuid("entity_id").notNull(),
    op: varchar("op", { length: 8 }).notNull().$type<SyncOperation>(),
    version: integer("version").default(1).notNull(),
    payload: jsonb("payload"),
    /** The device that made the change, so it can skip its own echo. */
    deviceId: uuid("device_id"),
    createdAt: createdAt(),
  },
  (t) => [index("sync_log_cursor_idx").on(t.businessId, t.seq)],
);

/**
 * One row per business, holding the next sync_log sequence number.
 *
 * Why not a bigserial: sequence values are handed out before commit, and
 * transactions commit out of order. Transaction A takes seq=100, B takes 101,
 * B commits first. A client pulling at that moment sees 101 and advances its
 * cursor. When A commits, seq=100 is already in the past — that change is
 * NEVER delivered to that device. Silently. Permanently.
 *
 * Taking the number from a row inside the transaction serialises numbering per
 * business, so a committed row can never be older than a delivered cursor.
 *
 * ponytail: one lock row per business. A single shop has very few concurrent
 * writes, so contention is nil. If one business ever writes hot enough to
 * contend, move to assigning seq under an advisory lock, or gate reads on
 * pg_snapshot_xmin so in-flight transactions are never skipped.
 */
export const syncCounters = pgTable("sync_counters", {
  businessId: uuid("business_id").primaryKey(),
  seq: bigint("seq", { mode: "number" }).default(0).notNull(),
});

/**
 * Idempotency. Clients retry — a dropped response must be safe to replay.
 * A mutation whose id is already here is a no-op that returns the stored result.
 */
export const appliedMutations = pgTable(
  "applied_mutations",
  {
    mutationId: uuid("mutation_id").primaryKey(),
    businessId: businessId(),
    result: jsonb("result"),
    appliedAt: createdAt(),
  },
  (t) => [index("applied_mutations_business_idx").on(t.businessId)],
);
