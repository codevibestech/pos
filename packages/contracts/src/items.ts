import { z } from "zod";

/** 18% arrives as 1800. Basis points keep tax rates integers end to end. */
const rateBp = z.number().int().min(0).max(100_000);
const paise = z.number().int().min(0);

export const ITEM_SERIAL_MAX_LENGTH = 25;
export const itemSerialNumberSchema = z.string().trim().min(1).max(ITEM_SERIAL_MAX_LENGTH);

export const createItemSchema = z.object({
  /** Client-generated UUIDv7 — devices create items offline. */
  id: z.string().uuid(),
  name: z.string().min(1).max(200),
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

// Current HTTP representation: priceIsInclusive is 0/1 and dates are ISO text.
// Storage adapters convert to local booleans/columns; the wire shape stays unchanged.
export const itemSchema = z.object({
  id: z.string().uuid(), businessId: z.string().uuid(), name: z.string(), hsn: z.string().nullable(),
  unit: z.string(), salePricePaise: z.number().int(), purchasePricePaise: z.number().int(),
  gstRateBp: z.number().int(), cessRateBp: z.number().int(), priceIsInclusive: z.union([z.literal(0), z.literal(1)]),
  lowStockAtMilli: z.number().int().nullable(), version: z.number().int(),
  createdAt: z.string().datetime({ offset: true }), updatedAt: z.string().datetime({ offset: true }),
  deletedAt: z.string().datetime({ offset: true }).nullable(),
});
export const itemResponseSchema = z.object({ item: itemSchema });
export const itemsResponseSchema = z.object({ items: z.array(itemSchema) });
export type Item = z.infer<typeof itemSchema>;

export const inventoryListResponseSchema = z.object({
  items: z.array(itemSchema.extend({
    stockQtyMilli: z.number().int().safe(),
    lowStock: z.boolean(),
  })),
  lowStockCount: z.number().int().nonnegative(),
});

export type CreateItemRequest = z.input<typeof createItemSchema>;
