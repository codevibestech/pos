import type { ItemPricingValues } from "@pos/contracts";
import { sql } from "drizzle-orm";
import { check, foreignKey, integer, jsonb, pgTable, uuid } from "drizzle-orm/pg-core";
import { updatedAt } from "./_shared.ts";
import { items } from "./items.ts";
import { users } from "./auth.ts";
export const itemPricing = pgTable(
  "item_pricing",
  {
    itemId: uuid("item_id").primaryKey(),
    businessId: uuid("business_id").notNull(),
    version: integer("version").notNull(),
    values: jsonb("values").$type<ItemPricingValues>().notNull(),
    updatedAt: updatedAt(),
    updatedByUserId: uuid("updated_by_user_id")
      .notNull()
      .references(() => users.id),
  },
  (table) => [
    foreignKey({
      name: "item_pricing_tenant_item_fk",
      columns: [table.businessId, table.itemId],
      foreignColumns: [items.businessId, items.id],
    }),
    check("item_pricing_version_positive", sql`${table.version} > 0`),
  ],
);
