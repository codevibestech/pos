import { sql } from "drizzle-orm";
import type { z } from "zod";
import type {
  ItemAlternativeUnit,
  ItemCustomFields,
  ItemImage,
  ItemSalesDiscount,
  ItemTracking,
  itemTypeSchema,
} from "@pos/contracts";
import {
  boolean,
  check,
  foreignKey,
  unique,
  uniqueIndex,
  uuid,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  varchar,
} from "drizzle-orm/pg-core";
import { businessId, createdAt, deletedAt, id, paise, qtyMilli, updatedAt } from "./_shared.ts";

export const itemCategories = pgTable(
  "item_categories",
  {
    id: id(),
    businessId: businessId(),
    name: varchar("name", { length: 120 }).notNull(),
    version: integer("version").default(1).notNull(),
    archivedAt: deletedAt(),
  },
  (table) => [
    unique("item_categories_business_id_id_key").on(table.businessId, table.id),
    uniqueIndex("item_categories_active_name_idx")
      .on(table.businessId, sql`lower(${table.name})`)
      .where(sql`${table.archivedAt} is null`),
  ],
);

export const items = pgTable(
  "items",
  {
    id: id(),
    businessId: businessId(),
    name: text("name").notNull(),
    type: varchar("type", { length: 7 })
      .$type<z.infer<typeof itemTypeSchema>>()
      .default("product")
      .notNull(),
    alternativeUnit: jsonb("alternative_unit").$type<ItemAlternativeUnit>(),
    salesDiscount: jsonb("sales_discount").$type<ItemSalesDiscount>(),
    tracking: jsonb("tracking").$type<ItemTracking>().default({ mode: "none" }).notNull(),
    customFields: jsonb("custom_fields").$type<ItemCustomFields>().default([]).notNull(),
    image: jsonb("image").$type<ItemImage>(),
    categoryId: uuid("category_id"),
    sku: varchar("sku", { length: 100 }),
    description: text("description"),
    showInOnlineStore: boolean("show_in_online_store").default(false).notNull(),
    /** HSN/SAC code for GST reporting. */
    hsn: varchar("hsn", { length: 8 }),
    unit: varchar("unit", { length: 16 }).default("PCS").notNull(),
    salePricePaise: paise("sale_price_paise").default(0).notNull(),
    purchasePricePaise: paise("purchase_price_paise").default(0).notNull(),
    /** GST rate in basis points. 18% is 1800. */
    gstRateBp: integer("gst_rate_bp").default(0).notNull(),
    cessRateBp: integer("cess_rate_bp").default(0).notNull(),
    /** Sale tax basis and compatibility field for older clients. */
    priceIsInclusive: smallint("price_is_inclusive").default(0).notNull(),
    // Null on pre-migration rows inherits the original shared tax basis.
    purchasePriceIncludesTax: boolean("purchase_price_includes_tax"),
    mrpPaise: paise("mrp_paise"),
    lowStockAtMilli: qtyMilli("low_stock_at_milli"),
    version: smallint("version").default(1).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    check("items_mrp_range", sql`${t.mrpPaise} BETWEEN 0 AND 9007199254740991`),
    unique("items_business_id_id_key").on(t.businessId, t.id),
    index("items_business_idx").on(t.businessId),
    index("items_category_idx").on(t.businessId, t.categoryId),
    foreignKey({
      name: "items_category_fk",
      columns: [t.businessId, t.categoryId],
      foreignColumns: [itemCategories.businessId, itemCategories.id],
    }),
    uniqueIndex("items_active_sku_idx")
      .on(t.businessId, sql`lower(${t.sku})`)
      .where(sql`${t.deletedAt} is null and ${t.sku} is not null`),
    check("items_type_valid", sql`${t.type} in ('product', 'service')`),
  ],
);
