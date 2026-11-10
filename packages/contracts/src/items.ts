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
    unit: z.string().trim().min(1).max(16),
    primaryQtyMilli: z.number().int().safe().positive(),
  })
  .strict();

export const itemSalesDiscountSchema = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("percent"), basisPoints: z.number().int().min(0).max(10_000) })
    .strict(),
  z.object({ kind: z.literal("fixed"), amountPaise: paise.safe() }).strict(),
]);

export type ItemAlternativeUnit = z.infer<typeof itemAlternativeUnitSchema>;
export type ItemSalesDiscount = z.infer<typeof itemSalesDiscountSchema>;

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
    godownId: godownIdSchema,
    qtyMilli: z.number().int().safe().positive(),
  })
  .strict();

export const itemBatchSchema = z
  .object({
    id: godownUuidSchema,
    number: z.string().trim().min(1).max(100),
    manufacturedOn: calendarDaySchema.nullable().default(null),
    expiresOn: calendarDaySchema.nullable().default(null),
    salePricePaise: paise.safe().nullable().default(null),
    purchasePricePaise: paise.safe().nullable().default(null),
    salePriceIncludesTax: z.boolean().default(true),
    purchasePriceIncludesTax: z.boolean().default(true),
    openingDate: calendarDaySchema.nullable().default(null),
    createdAt: z.string().datetime().nullable().default(null),
    archivedAt: z.string().datetime().nullable().default(null),
    openingAllocations: z.array(openingAllocationSchema).max(50).default([]),
  })
  .strict();

const serialSchema = z
  .object({
    id: godownUuidSchema,
    number: itemSerialNumberSchema,
    openingGodownId: godownIdSchema,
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
        id: godownUuidSchema,
        name: z.string().trim().min(1).max(120),
        value: z.string().max(1000),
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

export const itemImageSchema = z.object({ kind: z.literal("placeholder") }).strict();

export type ItemTracking = z.infer<typeof itemTrackingSchema>;
export type ItemCustomFields = z.infer<typeof itemCustomFieldsSchema>;
export type ItemImage = z.infer<typeof itemImageSchema>;

const itemMetadata = {
  tracking: itemTrackingSchema.default({ mode: "none" }),
  customFields: itemCustomFieldsSchema.default([]),
  image: itemImageSchema.nullable().default(null),
  alternativeUnit: itemAlternativeUnitSchema.nullable().default(null),
  salesDiscount: itemSalesDiscountSchema.nullable().default(null),
  type: itemTypeSchema.default("product"),
  categoryId: z.string().uuid().nullable().default(null),
  sku: z.string().trim().min(1).max(100).nullable().default(null),
  description: z.string().trim().max(2000).nullable().default(null),
  showInOnlineStore: z.boolean().default(false),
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
export const createItemCategorySchema = categoryMutation.extend({ name: categoryName });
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
  id: z.string().uuid(),
  name: z.string().min(1).max(200),
  ...itemMetadata,
  hsn: z.string().max(8).optional(),
  unit: z.string().max(16).default("PCS"),
  salePricePaise: paise.default(0),
  purchasePricePaise: paise.default(0),
  gstRateBp: rateBp.default(0),
  cessRateBp: rateBp.default(0),
  priceIsInclusive: z.boolean().default(false),
  lowStockAtMilli: z.number().int().min(0).nullable().optional(),
});

export const updateItemSchema = createItemSchema.omit({ id: true }).partial().extend({
  /** The version the client last saw, for conflict detection. */
  baseVersion: z.number().int().positive(),
});

export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type UpdateItemRequest = z.input<typeof updateItemSchema>;

// Current HTTP representation: priceIsInclusive is 0/1 and dates are ISO text.
// Storage adapters convert to local booleans/columns; the wire shape stays unchanged.
export const itemSchema = z.object({
  ...itemMetadata,
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  name: z.string(),
  hsn: z.string().nullable(),
  unit: z.string(),
  salePricePaise: z.number().int(),
  purchasePricePaise: z.number().int(),
  gstRateBp: z.number().int(),
  cessRateBp: z.number().int(),
  priceIsInclusive: z.union([z.literal(0), z.literal(1)]),
  lowStockAtMilli: z.number().int().nullable(),
  version: z.number().int(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
  deletedAt: z.string().datetime({ offset: true }).nullable(),
});
export const itemResponseSchema = z.object({ item: itemSchema });
export const itemsResponseSchema = z.object({ items: z.array(itemSchema) });
export type Item = z.infer<typeof itemSchema>;

export const inventoryListResponseSchema = z.object({
  items: z.array(
    itemSchema.extend({
      stockQtyMilli: z.number().int().safe(),
      lowStock: z.boolean(),
    }),
  ),
  lowStockCount: z.number().int().nonnegative(),
});

export type CreateItemRequest = z.input<typeof createItemSchema>;
