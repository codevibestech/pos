import { z } from "zod";
import { uuidSchema } from "./primitives.ts";

const paise = z.number().int().nonnegative().safe();
const rate = z.number().int().min(0).max(10000);
const id = uuidSchema.transform((value) => value.toLowerCase());
const timing = z.enum(["before-tax", "after-tax"]);
export const transactionInvoiceDiscountSchema = z.discriminatedUnion("type", [
  z.object({ timing, type: z.literal("percentage"), rateBp: rate }).strict(),
  z.object({ timing, type: z.literal("amount"), amountPaise: paise }).strict(),
]);
export const transactionInvoiceChargeSchema = z
  .object({
    id,
    name: z.string().trim().min(1).max(100),
    amountPaise: paise,
    gstRateBp: rate.default(0),
    cessRateBp: rate.default(0),
  })
  .strict();
const chargeAmounts = {
  taxablePaise: paise,
  cgstPaise: paise,
  sgstPaise: paise,
  igstPaise: paise,
  cessPaise: paise,
  totalPaise: paise,
};
export const transactionLinePricingSchema = z
  .object({
    beforeTaxDiscountPaise: paise,
    afterTaxDiscountPaise: paise,
    additionalCharges: z.array(z.object({ chargeId: id, ...chargeAmounts }).strict()),
    roundOffPaise: z.number().int().safe(),
  })
  .strict();
export const transactionPricingSchema = z
  .object({
    version: z.literal(1),
    invoiceDiscount: transactionInvoiceDiscountSchema.optional(),
    invoiceDiscountPaise: paise,
    additionalCharges: z.array(transactionInvoiceChargeSchema.extend(chargeAmounts)),
    roundOffMode: z.enum(["none", "auto", "manual"]),
  })
  .strict();
export type TransactionInvoiceDiscount = z.infer<typeof transactionInvoiceDiscountSchema>;
export type TransactionInvoiceCharge = z.input<typeof transactionInvoiceChargeSchema>;
export type TransactionLinePricing = z.infer<typeof transactionLinePricingSchema>;
export type TransactionPricing = z.infer<typeof transactionPricingSchema>;
