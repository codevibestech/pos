import type { ItemSettingsValues } from "@pos/contracts";
import { integer, jsonb, pgTable, uuid } from "drizzle-orm/pg-core";
import { updatedAt } from "./_shared.ts";
import { businesses } from "./businesses.ts";

export const businessItemSettings = pgTable("business_item_settings", {
  businessId: uuid("business_id")
    .primaryKey()
    .references(() => businesses.id),
  version: integer("version").notNull(),
  values: jsonb("values").$type<ItemSettingsValues>().notNull(),
  updatedAt: updatedAt(),
  updatedByUserId: uuid("updated_by_user_id").notNull(),
});
