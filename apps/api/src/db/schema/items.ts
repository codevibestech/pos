import { index, integer, pgTable, smallint, text, varchar } from "drizzle-orm/pg-core";
import { businessId, createdAt, deletedAt, id, paise, qtyMilli, updatedAt } from "./_shared.ts";

export const items = pgTable(
  "items",
  {
    id: id(),
    businessId: businessId(),
    name: text("name").notNull(),
    /** HSN/SAC code for GST reporting. */
    hsn: varchar("hsn", { length: 8 }),
    unit: varchar("unit", { length: 16 }).default("PCS").notNull(),
    salePricePaise: paise("sale_price_paise").default(0).notNull(),
    purchasePricePaise: paise("purchase_price_paise").default(0).notNull(),
    /** GST rate in basis points. 18% is 1800. */
    gstRateBp: integer("gst_rate_bp").default(0).notNull(),
    cessRateBp: integer("cess_rate_bp").default(0).notNull(),
    /** True when salePrice already includes GST. */
    priceIsInclusive: smallint("price_is_inclusive").default(0).notNull(),
    lowStockAtMilli: qtyMilli("low_stock_at_milli"),
    version: smallint("version").default(1).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("items_business_idx").on(t.businessId)],
);
