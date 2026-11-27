import { z } from "zod";
import { uuidSchema } from "./primitives.ts";
import { MAX_PROFILE_VERSION } from "./businesses.ts";
const id = uuidSchema.transform((value) => value.toLowerCase());
export const itemPriceSchema = z
  .object({ pricePaise: z.number().int().nonnegative().safe(), priceIncludesTax: z.boolean() })
  .strict();
export const itemWholesalePriceSchema = itemPriceSchema.extend({
  minQtyMilli: z.number().int().positive().safe(),
});
export const itemPricingValuesSchema = z
  .object({
    wholesale: itemWholesalePriceSchema.nullable(),
    partyPrices: z
      .array(itemPriceSchema.extend({ partyId: id }))
      .max(500)
      .refine(
        (rows) => new Set(rows.map((row) => row.partyId)).size === rows.length,
        "Party prices must be unique",
      ),
  })
  .strict();
export const itemPricingSchema = itemPricingValuesSchema.extend({
  businessId: id,
  itemId: id,
  version: z.number().int().min(0).max(MAX_PROFILE_VERSION),
  updatedAt: z.string().datetime().nullable(),
  updatedByUserId: id.nullable(),
});
export const itemPricingResponseSchema = z.object({ pricing: itemPricingSchema }).strict();
const mutation = z
  .object({
    mutationId: id,
    baseVersion: z
      .number()
      .int()
      .min(0)
      .max(MAX_PROFILE_VERSION - 1),
  })
  .strict();
export const patchItemPricingSchema = mutation.extend({
  wholesale: itemWholesalePriceSchema.nullable(),
});
export const putItemPartyPriceSchema = mutation.merge(itemPriceSchema);
export const deleteItemPartyPriceSchema = mutation;
export type ItemPricingValues = z.infer<typeof itemPricingValuesSchema>;
export type PatchItemPricingInput = z.input<typeof patchItemPricingSchema>;
export type PutItemPartyPriceInput = z.input<typeof putItemPartyPriceSchema>;
export type DeleteItemPartyPriceInput = z.input<typeof deleteItemPartyPriceSchema>;
