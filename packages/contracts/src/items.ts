import { z } from "zod";
import { godownIdSchema, godownUuidSchema } from "./inventory.ts";
import { calendarDaySchema } from "./payment-preview.ts";

/** 18% arrives as 1800. Basis points keep tax rates integers end to end. */
const rateBp = z.number().int().min(0).max(100_000);
const paise = z.number().int().min(0);

export const ITEM_SERIAL_MAX_LENGTH = 25;
export const itemSerialNumberSchema = z.string().trim().min(1).max(ITEM_SERIAL_MAX_LENGTH);

export const itemTypeSchema = z.enum(["product", "service"]);
// Item editor presets in basis points. Existing items can carry other rates.
export const ITEM_GST_RATE_PRESETS_BP = [0, 25, 150, 300, 500, 600, 890, 1200, 1800, 2800] as const;
// One alternative unit contains this many thousandths of the primary unit.
export const itemAlternativeUnitSchema = z
  .object({
    unit: z
      .string()
      .trim()
      .min(1)
      .max(16)
      .describe(
        "Alternative selling-unit label; must differ from the item primary unit, ignoring case.",
      ),
    primaryQtyMilli: z
      .number()
      .int()
      .safe()
      .positive()
      .describe("Primary-unit thousandths in one alternative unit. BOX=12 PCS means 12000."),
  })
  .strict();

export const itemSalesDiscountSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("percent"),
      basisPoints: z
        .number()
        .int()
        .min(0)
        .max(10_000)
        .describe("Percent in basis points: 1500 means 15%; range 0–10000."),
    })
    .strict(),
  z
    .object({
      kind: z.literal("fixed"),
      amountPaise: paise
        .safe()
        .describe("Fixed default sales discount per line in nonnegative integer paise."),
    })
    .strict(),
]);

export type ItemAlternativeUnit = z.infer<typeof itemAlternativeUnitSchema>;
export type ItemSalesDiscount = z.infer<typeof itemSalesDiscountSchema>;

/** Preserve the legacy combined flag while resolving independent sale/purchase bases. */
export function resolveItemTaxBasis(current: { priceIsInclusive: number; purchasePriceIncludesTax?: boolean | null | undefined } | null,
  changes: { priceIsInclusive?: boolean | undefined; salePriceIncludesTax?: boolean | undefined; purchasePriceIncludesTax?: boolean | undefined }) {
  const sale = current ? current.priceIsInclusive === 1 : changes.priceIsInclusive ?? false;
  const purchase = current?.purchasePriceIncludesTax ?? sale;
  return {
    salePriceIncludesTax: changes.salePriceIncludesTax ?? changes.priceIsInclusive ?? sale,
    purchasePriceIncludesTax: changes.purchasePriceIncludesTax ?? (!current || (changes.priceIsInclusive !== undefined && sale === purchase) ? changes.priceIsInclusive ?? false : purchase),
  };
}

export function itemAlternativeUnitError(
  type: z.infer<typeof itemTypeSchema>,
  primaryUnit: string,
  alternativeUnit: ItemAlternativeUnit | null,
): string | undefined {
  if (!alternativeUnit) return undefined;
  if (type === "service") return "Alternative stock units are only supported for products";
  if (primaryUnit.trim().toLowerCase() === alternativeUnit.unit.toLowerCase())
    return "Alternative unit must differ from the primary unit";
  return undefined;
}

const openingAllocationSchema = z
  .object({
    godownId: godownIdSchema.describe("Use main or an active selected-business godown UUID."),
    qtyMilli: z
      .number()
      .int()
      .safe()
      .positive()
      .describe("Positive quantity in thousandths of the primary stock unit."),
  })
  .strict();

export const itemBatchSchema = z
  .object({
    id: godownUuidSchema.describe(
      "Stable client-generated UUID for this batch, serial identity or custom definition. Keep it when renaming; never use the display label as identity.",
    ),
    number: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe("Batch label, unique ignoring case within this item."),
    manufacturedOn: calendarDaySchema
      .nullable()
      .default(null)
      .describe("Manufacture calendar date YYYY-MM-DD, or null."),
    expiresOn: calendarDaySchema
      .nullable()
      .default(null)
      .describe("Expiry YYYY-MM-DD, or null. Must not precede manufacture."),
    salePricePaise: paise
      .safe()
      .nullable()
      .default(null)
      .describe(
        "Optional batch sale price per primary unit in integer paise; null has no batch override.",
      ),
    purchasePricePaise: paise
      .safe()
      .nullable()
      .default(null)
      .describe(
        "Optional batch purchase price per primary unit in integer paise; null has no batch override.",
      ),
    salePriceIncludesTax: z
      .boolean()
      .default(true)
      .describe("Whether this batch sale price includes tax; default true."),
    purchasePriceIncludesTax: z
      .boolean()
      .default(true)
      .describe("Whether this batch purchase price includes tax; default true."),
    openingDate: calendarDaySchema
      .nullable()
      .default(null)
      .describe(
        "Intended batch opening date YYYY-MM-DD; setup metadata alone does not post stock.",
      ),
    createdAt: z
      .string()
      .datetime()
      .nullable()
      .default(null)
      .describe(
        "Batch creation instant; server assigns it on item setup. Null accepted as an input placeholder.",
      ),
    archivedAt: z
      .string()
      .datetime()
      .nullable()
      .default(null)
      .describe(
        "Batch archive instant in reads; item setup keeps active batches. Use batch mutation endpoints for live lifecycle.",
      ),
    openingAllocations: z
      .array(openingAllocationSchema)
      .max(50)
      .default([])
      .describe(
        "Up to 50 intended godown openings; locations unique. This saves setup, not stock movements.",
      ),
  })
  .strict();

const serialSchema = z
  .object({
    id: godownUuidSchema.describe(
      "Stable client-generated UUID for this batch, serial identity or custom definition. Keep it when renaming; never use the display label as identity.",
    ),
    number: itemSerialNumberSchema.describe(
      "Trimmed serial/IMEI label, 1–25 characters; unique ignoring case within the item.",
    ),
    openingGodownId: godownIdSchema.describe(
      "Intended opening location; post serial opening separately to make it available.",
    ),
  })
  .strict();

function uniqueKeys(keys: string[]) {
  return new Set(keys).size === keys.length;
}

export const itemTrackingSchema = z
  .discriminatedUnion("mode", [
    z.object({ mode: z.literal("none") }).strict(),
    z.object({ mode: z.literal("batch"), batches: z.array(itemBatchSchema).max(100) }).strict(),
    z.object({ mode: z.literal("serial"), serials: z.array(serialSchema).max(500) }).strict(),
  ])
  .superRefine((tracking, ctx) => {
    if (tracking.mode === "none") return;
    const key = tracking.mode === "batch" ? "batches" : "serials";
    const entries = tracking.mode === "batch" ? tracking.batches : tracking.serials;
    if (
      !uniqueKeys(entries.map(({ id }) => id)) ||
      !uniqueKeys(entries.map(({ number }) => number.toLowerCase()))
    ) {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: "IDs and numbers must be unique within an item",
      });
    }
    if (tracking.mode === "batch")
      tracking.batches.forEach((batch, index) => {
        if (batch.manufacturedOn && batch.expiresOn && batch.expiresOn < batch.manufacturedOn)
          ctx.addIssue({
            code: "custom",
            path: ["batches", index, "expiresOn"],
            message: "Expiry cannot precede manufacture",
          });
        if (!uniqueKeys(batch.openingAllocations.map(({ godownId }) => godownId)))
          ctx.addIssue({
            code: "custom",
            path: ["batches", index, "openingAllocations"],
            message: "Godowns must be unique within a batch",
          });
      });
  });

export const itemCustomFieldsSchema = z
  .array(
    z
      .object({
        id: godownUuidSchema.describe(
          "Stable client-generated UUID for this batch, serial identity or custom definition. Keep it when renaming; never use the display label as identity.",
        ),
        name: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .describe(
            "Custom field caption, 1–120 trimmed characters. Stable id preserves identity when renamed.",
          ),
        value: z
          .string()
          .max(1000)
          .describe(
            "Custom metadata text up to 1000 characters; not a calculated financial value.",
          ),
      })
      .strict(),
  )
  .max(20)
  .refine(
    (fields) =>
      uniqueKeys(fields.map(({ id }) => id)) &&
      uniqueKeys(fields.map(({ name }) => name.toLowerCase())),
    "Custom field IDs and names must be unique within an item",
  );

export const itemImageSchema = z
  .object({
    kind: z
      .literal("placeholder")
      .describe("Dummy media marker only; no uploaded file or URL exists."),
  })
  .strict();

export type ItemTracking = z.infer<typeof itemTrackingSchema>;
export type ItemCustomFields = z.infer<typeof itemCustomFieldsSchema>;
export type ItemImage = z.infer<typeof itemImageSchema>;

const itemMetadata = {
  tracking: itemTrackingSchema
    .default({ mode: "none" })
    .describe(
      "none: untracked; batch: up to 100 batches; serial: up to 500 serial identities. Products only for tracked modes. Collections replace on PATCH; omit to preserve.",
    ),
  customFields: itemCustomFieldsSchema
    .default([])
    .describe(
      "Up to 20 custom values with unique IDs/names. PATCH replaces the array; empty clears it; omission preserves it.",
    ),
  image: itemImageSchema
    .nullable()
    .default(null)
    .describe(
      "Only {kind: placeholder} dummy media, or null. No URL/upload/storage. Omit on PATCH to preserve, null to clear.",
    ),
  alternativeUnit: itemAlternativeUnitSchema
    .nullable()
    .default(null)
    .describe(
      "Product-only alternate-unit conversion, or null. PATCH omission preserves; null clears.",
    ),
  salesDiscount: itemSalesDiscountSchema
    .nullable()
    .default(null)
    .describe(
      "Default sales discount: percent uses basisPoints 0–10000; fixed uses nonnegative integer amountPaise per line. Null clears; PATCH omission preserves.",
    ),
  type: itemTypeSchema
    .default("product")
    .describe("product tracks goods; service never moves stock. On PATCH, type can change only before stock or invoice activity and while the item has no batch or serial tracking."),
  categoryId: z
    .string()
    .uuid()
    .nullable()
    .default(null)
    .describe(
      "Active category UUID from this business, or null. PATCH omission preserves; null clears.",
    ),
  sku: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .nullable()
    .default(null)
    .describe(
      "Optional user item code, trimmed 1–100 characters and unique ignoring case among active tenant items. Null clears.",
    ),
  description: z
    .string()
    .trim()
    .max(2000)
    .nullable()
    .default(null)
    .describe(
      "Optional description up to 2000 trimmed characters; null clears. PATCH omission preserves.",
    ),
  showInOnlineStore: z
    .boolean()
    .default(false)
    .describe(
      "Saved online-store visibility preference, default false; this endpoint does not publish a store.",
    ),
};

const categoryName = z.string().trim().min(1).max(120);
const categoryMutation = z
  .object({
    mutationId: z
      .string()
      .uuid()
      .transform((id) => id.toLowerCase()),
  })
  .strict();
export const createItemCategorySchema = categoryMutation.extend({ id: godownUuidSchema.optional(), name: categoryName });
export const updateItemCategorySchema = categoryMutation
  .extend({
    baseVersion: z.number().int().positive().max(2147483646),
    name: categoryName.optional(),
    archived: z.boolean().optional(),
  })
  .refine((value) => value.name !== undefined || value.archived !== undefined, "Provide a change");
export const itemCategorySchema = z.object({
  id: z.string().uuid(),
  name: categoryName,
  version: z.number().int().positive(),
  archived: z.boolean(),
});
export const itemCategoryResponseSchema = z.object({ category: itemCategorySchema });
export const itemCategoriesResponseSchema = z.object({ categories: z.array(itemCategorySchema) });
export type CreateItemCategoryInput = z.input<typeof createItemCategorySchema>;
export type UpdateItemCategoryInput = z.input<typeof updateItemCategorySchema>;

export const createItemSchema = z.object({
  /** Client-generated UUIDv7 — devices create items offline. */
  id: z
    .string()
    .uuid()
    .describe("Client-generated item UUID; keep it across retries and later stock setup."),
  name: z.string().min(1).max(200).describe("Item display name, 1–200 characters."),
  mutationId: z
    .string()
    .uuid()
    .optional()
    .describe(
      "Optional client-generated retry UUID. Reuse it with the same payload. Omit only for legacy callers; the server derives a stable actor/resource/request-bound retry identity.",
    ),
  ...itemMetadata,
  hsn: z
    .string()
    .max(8)
    .optional()
    .describe(
      "HSN/SAC text up to 8 characters; omit on creation for no code, omit on PATCH to preserve. Empty string clears the displayed code.",
    ),
  unit: z
    .string()
    .max(16)
    .default("PCS")
    .describe(
      "Primary unit label up to 16 characters, default PCS. Cannot change after stock activity.",
    ),
  salePricePaise: paise
    .default(0)
    .describe("Nonnegative integer sale price per primary unit in paise; default 0."),
  purchasePricePaise: paise
    .default(0)
    .describe("Nonnegative integer purchase price per primary unit in paise; default 0."),
  gstRateBp: rateBp
    .default(0)
    .describe(
      "Catalogue GST basis points, schema range 0–100000; 1800 means 18%. Default 0. Voucher rules may be narrower.",
    ),
  cessRateBp: rateBp
    .default(0)
    .describe(
      "Catalogue cess basis points, schema range 0–100000; default 0. Voucher rules may be narrower.",
    ),
  priceIsInclusive: z
    .boolean()
    .default(false)
    .describe(
      "Legacy combined tax flag. New fields take precedence. On PATCH it updates sales and also purchases if their settings still match, unless purchasePriceIncludesTax is provided.",
    ),
  salePriceIncludesTax: z.boolean().optional().describe("True if the catalogue sale price includes tax. Omit on PATCH to keep the current value unless writing the legacy flag."),
  purchasePriceIncludesTax: z.boolean().optional().describe("True if the catalogue purchase price includes tax. Omit on PATCH to keep the current value unless writing the legacy flag on an item whose flags still match."),
  mrpPaise: z.number().int().safe().nonnegative().nullable().optional().describe("Optional product MRP per primary unit in integer paise. Send null to clear. Omit on PATCH to preserve. It does not recalculate invoices."),
  lowStockAtMilli: z
    .number()
    .int()
    .min(0)
    .nullable()
    .optional()
    .describe(
      "Product low-stock threshold in primary-unit thousandths. Null disables; zero is a real threshold. Defaults to null on create; omit on PATCH to preserve. Services require null.",
    ),
});

export const updateItemSchema = createItemSchema
  .omit({ id: true })
  .partial()
  .extend({
    /** The version the client last saw, for conflict detection. */
    baseVersion: z
      .number()
      .int()
      .positive()
      .max(2147483646)
      .describe(
        "Version from the item you read, not a newly fetched version substituted during save. A stale version returns 409. Reuse this original version when retrying an uncertain save.",
      ),
  });

const itemLifecycleSchema = z
  .object({
    baseVersion: z
      .number()
      .int()
      .positive()
      .max(2147483646)
      .describe(
        "Required version from the item being changed. Reuse the original version on retry.",
      ),
    mutationId: z
      .string()
      .uuid()
      .optional()
      .describe(
        "Optional client-generated retry UUID, reused with the same item/version. Without it the server derives a stable actor/resource/request-bound identity.",
      ),
  })
  .strict();
export const deleteItemSchema = itemLifecycleSchema;
export const restoreItemSchema = itemLifecycleSchema;
export type DeleteItemRequest = z.input<typeof deleteItemSchema>;
export type RestoreItemRequest = z.input<typeof restoreItemSchema>;

export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type UpdateItemRequest = z.input<typeof updateItemSchema>;

// Current HTTP representation: priceIsInclusive is 0/1 and dates are ISO text.
// Storage adapters convert to local booleans/columns; the wire shape stays unchanged.
export const itemSchema = z.object({
  ...itemMetadata,
  id: z.string().uuid().describe("Item UUID assigned by the client."),
  businessId: z.string().uuid().describe("Selected business UUID from verified server context."),
  name: z.string().describe("Stored item display name."),
  hsn: z.string().nullable().describe("Stored HSN/SAC text, nullable for no code."),
  unit: z.string().describe("Primary stock-unit label."),
  salePricePaise: z
    .number()
    .int()
    .describe("Catalogue sale price per primary unit in integer paise."),
  purchasePricePaise: z
    .number()
    .int()
    .describe("Catalogue purchase price per primary unit in integer paise."),
  gstRateBp: z.number().int().describe("Catalogue GST rate in basis points."),
  cessRateBp: z.number().int().describe("Catalogue cess rate in basis points."),
  priceIsInclusive: z
    .union([z.literal(0), z.literal(1)])
    .describe("Legacy sale tax basis: 0 excludes tax, 1 includes tax. Writes accept boolean."),
  salePriceIncludesTax: z.boolean().optional().describe("Resolved catalogue sale tax basis. Older responses and replay receipts may omit it."),
  purchasePriceIncludesTax: z.boolean().optional().describe("Resolved catalogue purchase tax basis. Older responses and replay receipts may omit it; use the legacy flag in that case."),
  mrpPaise: z.number().int().safe().nonnegative().nullable().optional().describe("Catalogue MRP per primary unit in paise or null when unset. Older responses may omit it."),
  lowStockAtMilli: z
    .number()
    .int()
    .nullable()
    .describe("Primary-unit thousandths low-stock threshold; null means disabled."),
  version: z.number().int().describe("Server version; send as baseVersion on the next write."),
  createdAt: z.string().datetime({ offset: true }).describe("Server creation ISO timestamp."),
  updatedAt: z.string().datetime({ offset: true }).describe("Server last-update ISO timestamp."),
  deletedAt: z
    .string()
    .datetime({ offset: true })
    .nullable()
    .describe("Server soft-deletion ISO timestamp, or null for active."),
});
export const itemActivityResponseSchema = z.object({
  hasStockActivity: z.boolean().describe("True if the item has any stock movement, even if the current balance is zero."),
  hasInvoiceActivity: z.boolean().describe("True if the item appears on a posted invoice, including a later cancelled invoice."),
});

export const itemResponseSchema = z.object({ item: itemSchema });
export const itemsResponseSchema = z.object({ items: z.array(itemSchema) });
export type Item = z.infer<typeof itemSchema>;

export const inventoryItemSchema = itemSchema.extend({
  stockQtyMilli: z
    .number()
    .int()
    .safe()
    .describe(
      "Current stock across godowns in primary-unit thousandths, including negative stock where recorded.",
    ),
  lowStock: z
    .boolean()
    .describe("True when the saved low-stock threshold is set and stock is at or below it."),
});
export const inventoryListResponseSchema = z.object({
  items: z.array(inventoryItemSchema),
  lowStockCount: z.number().int().nonnegative(),
});

const inventoryPageNumber = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .pipe(z.coerce.number().int());
const catalogSearchText = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^\u0000\uD800-\uDFFF]*$/u);
export const inventorySearchQuerySchema = z
  .object({
    page: inventoryPageNumber
      .pipe(z.number().min(1).max(10000))
      .default(1)
      .describe("Page number starting at 1. Maximum 10000. Default 1."),
    perPage: inventoryPageNumber
      .pipe(z.number().min(1).max(100))
      .default(25)
      .describe("Rows per page, 1–100. Default 25."),
    search: catalogSearchText
      .optional()
      .describe(
        "Literal case-insensitive substring of name, SKU, HSN/SAC, category name, active batch number, serial number or stored custom field value. Trimmed, up to 200 characters.",
      ),
    itemId: godownUuidSchema
      .transform((value) => value.toLowerCase())
      .optional()
      .describe("Exact item UUID for reopening an item from a link."),
    sku: catalogSearchText
      .max(100)
      .optional()
      .describe(
        "Exact case-insensitive SKU lookup for current scanner workflows. Separate barcode identities are not assigned by this API.",
      ),
    categoryId: godownUuidSchema
      .transform((value) => value.toLowerCase())
      .optional()
      .describe("Exact item category UUID from GET /items/categories."),
    type: itemTypeSchema.optional().describe("product for goods or service for non-stock items."),
    status: z
      .enum(["active", "archived", "all"])
      .optional()
      .describe("Active items by default, archived items only, or both. Summary counts always cover active items."),
    lowStock: z
      .enum(["true", "false"])
      .optional()
      .describe(
        "true shows low-stock items; false shows items that are not low stock. Omit for both.",
      ),
    sortBy: z
      .enum(["name", "stock", "createdAt"])
      .default("name")
      .describe("Sort by case-insensitive name, numeric stock or creation time."),
    sortOrder: z
      .enum(["asc", "desc"])
      .default("asc")
      .describe("Ascending or descending. Item UUID ascending breaks ties."),
    includeSummary: z
      .enum(["true", "false"])
      .optional()
      .describe(
        "Set true for whole-business counts used by Inventory. Omit or false for a lighter picker response.",
      ),
  })
  .strict();
export type InventorySearchQuery = z.input<typeof inventorySearchQuerySchema>;

const inventoryCount = z.number().int().nonnegative().safe();
export const inventorySearchResponseSchema = z
  .object({
    items: z
      .array(inventoryItemSchema)
      .describe("Active item and stock data for the requested page."),
    page: z.number().int().positive().describe("Resolved page number."),
    perPage: z.number().int().positive().describe("Resolved maximum rows per page."),
    totalCount: inventoryCount.describe("Number of items matching all filters before paging."),
    summary: z
      .object({
        lowStockCount: inventoryCount.describe(
          "Count of active items at or below their saved low-stock threshold, independent of filters and page.",
        ),
        categoryCounts: z
          .array(
            z.object({
              categoryId: godownUuidSchema.describe("Assigned category UUID."),
              itemCount: inventoryCount.describe(
                "Active items assigned to this category. Absent categories have zero items.",
              ),
            }),
          )
          .describe("Counts grouped by assigned category across the business."),
      })
      .optional()
      .describe(
        "Included only if includeSummary=true. Covers all active items in the selected business.",
      ),
  })
  .strict();
export type InventorySearchPage = z.output<typeof inventorySearchResponseSchema>;

export type CreateItemRequest = z.input<typeof createItemSchema>;
