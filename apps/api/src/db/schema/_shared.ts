import { bigint, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Money. Always paise, always an integer. `mode: "number"` keeps the value a
 * JS number rather than a string — see db/types.ts for why that matters.
 */
export const paise = (name: string) => bigint(name, { mode: "number" });

/** Quantity scaled by 1000. 1.5 kg is 1500. */
export const qtyMilli = (name: string) => bigint(name, { mode: "number" });

/**
 * Tenant key. On every table that holds business data, and backed by an RLS
 * policy in drizzle/manual/0001_rls.sql.
 */
export const businessId = () => uuid("business_id").notNull();

/** IDs are UUIDv7 generated on the client — offline creation needs them. */
export const id = () => uuid("id").primaryKey();

export const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

export const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).defaultNow().notNull();

/** Soft delete. A hard delete has nothing left to sync, and GST records stay. */
export const deletedAt = () => timestamp("deleted_at", { withTimezone: true });
