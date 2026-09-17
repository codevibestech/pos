import { index, pgTable, smallint, text, varchar } from "drizzle-orm/pg-core";
import { businessId, createdAt, deletedAt, id, updatedAt } from "./_shared.ts";

/** Customers and suppliers. Master data: mutable, last-write-wins on sync. */
export const parties = pgTable(
  "parties",
  {
    id: id(),
    businessId: businessId(),
    name: text("name").notNull(),
    phone: varchar("phone", { length: 20 }),
    gstin: varchar("gstin", { length: 15 }),
    /** Needed to decide intra vs inter-state supply on every invoice. */
    stateCode: smallint("state_code"),
    address: text("address"),
    /** Bumped on every update; the sync layer uses it for conflict detection. */
    version: smallint("version").default(1).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("parties_business_idx").on(t.businessId)],
);
