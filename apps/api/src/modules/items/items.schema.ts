import { z } from "zod";

/** 18% arrives as 1800. Basis points keep tax rates integers end to end. */
const rateBp = z.number().int().min(0).max(100_000);
const paise = z.number().int().min(0);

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
