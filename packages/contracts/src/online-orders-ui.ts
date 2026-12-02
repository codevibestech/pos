import { z } from "zod";
import { phoneSchema } from "./primitives.ts";
import {
  onlineOrderSchema,
  storeQuoteSchema,
  shopperProfileSchema,
} from "./online-orders-preview.ts";
import {
  onlineCheckoutSchema,
  type OnlineCheckoutInput,
  onlineOrderSubmitSchema,
  shopperSessionSchema,
  onlineShippingSchema,
  onlineInvoiceSubmitSchema,
  onlineOrderCancelSchema,
} from "./online-orders.ts";
import { patchOnlineStoreSchema } from "./online-store.ts";

// Presentation models support both real order lifecycles and explicitly separate demos.
export const onlineOrderViewSchema = onlineOrderSchema.extend({
  number: z.union([z.string(), z.number()]),
  status: z.enum(["open", "invoiced", "cancelled"]),
  payment: z.enum(["cash-on-delivery", "upi"]),
  recipient: shopperProfileSchema.nullable(),
  quote: storeQuoteSchema.nullable(),
  totalPaise: z.number().int().safe().nonnegative().optional(),
  expiresOn: z.string().optional(),
  version: z.number().int().optional(),
  invoiceId: z.string().uuid().nullable().optional(),
  upi: z.object({ upiUri: z.string(), svg: z.string() }).nullable().optional(),
});
export type OnlineOrderViewModel = z.infer<typeof onlineOrderViewSchema>;
export const onlineOrderListViewSchema = onlineOrderViewSchema
  .omit({ recipient: true, quote: true })
  .extend({
    recipient: z.object({ name: z.string() }),
    quote: storeQuoteSchema.optional(),
  });
export type OnlineOrderListViewModel = z.infer<typeof onlineOrderListViewSchema>;
export const liveShopperSessionSchema = shopperSessionSchema.extend({ phone: phoneSchema });
export type LiveShopperSession = z.infer<typeof liveShopperSessionSchema>;
export const liveCheckoutPendingSchema = z.object({
  live: z.literal(true),
  phone: phoneSchema,
  request: onlineOrderSubmitSchema,
});
export type LiveCheckoutPending = z.infer<typeof liveCheckoutPendingSchema>;
export const checkoutAddressFormSchema = onlineShippingSchema;
export const onlineOrderWriteAttemptSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("settings"), input: patchOnlineStoreSchema }),
  z.object({ kind: z.literal("cancel"), id: z.string().uuid(), input: onlineOrderCancelSchema }),
  z.object({ kind: z.literal("invoice"), id: z.string().uuid(), input: onlineInvoiceSubmitSchema }),
]);
export type OnlineOrderWriteAttempt = z.input<typeof onlineOrderWriteAttemptSchema>;

/** Canonical identity of the checkout terms the shopper has just reviewed. */
export function onlineCheckoutReviewKey(input: OnlineCheckoutInput) {
  return JSON.stringify(onlineCheckoutSchema.parse(input));
}
