import type { BusinessCustomField } from "@pos/contracts";
import { boolean, index, integer, jsonb, pgTable, smallint, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { createdAt, deletedAt, id, updatedAt } from "./_shared.ts";

export const businesses = pgTable("businesses", {
  id: id(),
  name: text("name").notNull(),
  gstin: varchar("gstin", { length: 15 }),
  /** GST state code, e.g. 29 for Karnataka. Decides intra vs inter-state. */
  stateCode: smallint("state_code").notNull(),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 254 }),
  billingAddress: text("billing_address"),
  pincode: varchar("pincode", { length: 6 }),
  city: varchar("city", { length: 120 }),
  /** null is legacy/unknown, not an assertion that the business is unregistered. */
  gstRegistered: boolean("gst_registered"),
  panNumber: varchar("pan_number", { length: 10 }),
  businessTypes: jsonb("business_types").$type<string[]>().default([]).notNull(),
  industryType: varchar("industry_type", { length: 80 }),
  registrationType: varchar("registration_type", { length: 80 }),
  customFields: jsonb("custom_fields").$type<BusinessCustomField[]>().default([]).notNull(),
  version: integer("version").default(1).notNull(),
  updatedByUserId: uuid("updated_by_user_id"),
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
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("devices_business_idx").on(t.businessId)],
);
