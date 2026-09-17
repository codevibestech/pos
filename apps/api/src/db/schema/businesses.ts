import { index, pgTable, smallint, text, uuid, varchar } from "drizzle-orm/pg-core";
import { createdAt, deletedAt, id, updatedAt } from "./_shared.ts";

export const businesses = pgTable("businesses", {
  id: id(),
  name: text("name").notNull(),
  gstin: varchar("gstin", { length: 15 }),
  /** GST state code, e.g. 29 for Karnataka. Decides intra vs inter-state. */
  stateCode: smallint("state_code").notNull(),
  phone: varchar("phone", { length: 20 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});

/**
 * A registered device (phone, counter PC). Each owns an invoice series, so it
 * can number bills offline without asking the server.
 */
export const devices = pgTable(
  "devices",
  {
    id: id(),
    businessId: uuid("business_id").notNull(),
    /** C1, C2, ... — the series segment in INV/C1/2526/0001. */
    counterCode: varchar("counter_code", { length: 8 }).notNull(),
    label: text("label"),
    platform: text("platform"),
    lastSeenAt: createdAt(),
    createdAt: createdAt(),
  },
  (t) => [index("devices_business_idx").on(t.businessId)],
);
