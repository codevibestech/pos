import { sql } from "drizzle-orm";
import { integer, pgTable, text, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { businesses } from "./businesses.ts";
import { businessId, createdAt, id, updatedAt } from "./_shared.ts";

export const godowns = pgTable("godowns", {
  id: id(),
  businessId: businessId().references(() => businesses.id),
  name: text("name").notNull(),
  address: text("address"),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
}, table => [
  unique("godowns_business_id_id_key").on(table.businessId, table.id),
  uniqueIndex("godowns_active_name_idx").on(table.businessId, sql`lower(${table.name})`)
    .where(sql`${table.archivedAt} is null`),
]);
