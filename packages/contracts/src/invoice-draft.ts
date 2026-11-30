import { z } from "zod";
import {
  createTransactionSchema,
  postedTransactionSchema,
  transactionLineInputSchema,
} from "./transactions.ts";
import { invoiceSettingsValuesSchema } from "./invoice-settings.ts";
import { partyShippingSchema } from "./parties.ts";
import { calendarDaySchema } from "./payment-preview.ts";
import { godownIdSchema } from "./inventory.ts";

export const invoiceDraftLineSchema = transactionLineInputSchema.extend({
  ratePaise: transactionLineInputSchema.shape.ratePaise.optional(),
  gstRateBp: transactionLineInputSchema.shape.gstRateBp.optional(),
  cessRateBp: z.number().int().min(0).max(10000).optional(),
  discountPaise: z.number().int().nonnegative().safe().optional(),
  rateIsInclusive: z.boolean().optional(),
});
export const previewInvoiceSchema = createTransactionSchema
  .innerType()
  .omit({ mutationId: true, number: true })
  .extend({
    supplyType: z.enum(["intra", "inter"]).optional(),
    lines: z.array(invoiceDraftLineSchema).min(1).max(500),
  })
  .strict();
export const previewInvoiceResponseSchema = z
  .object({
    input: createTransactionSchema.innerType().omit({ mutationId: true, number: true }),
    invoice: postedTransactionSchema.omit({
      number: true,
      createdAt: true,
      createdByUserId: true,
      deviceId: true,
    }),
    party: z.object({
      id: z.string().uuid(),
      version: z.number().int(),
      name: z.string(),
      address: z.string().nullable(),
      shipping: partyShippingSchema,
      balancePaise: z.number().int().safe(),
      creditLimitPaise: z.number().int().nonnegative().safe().nullable(),
      suggestedDueDate: calendarDaySchema,
    }),
    settings: z.object({
      version: z.number().int(),
      values: invoiceSettingsValuesSchema,
      terms: z.string(),
      bankAccountId: z.string().uuid().nullable(),
      paymentQrBankAccountId: z.string().uuid().nullable(),
    }),
    priceSources: z.array(
      z.object({
        lineId: z.string().uuid(),
        source: z.enum(["regular", "batch", "wholesale", "party", "override"]),
        pricingVersion: z.number().int().nonnegative(),
      }),
    ),
    availability: z.array(
      z.object({
        itemId: z.string().uuid(),
        godownId: godownIdSchema,
        batchId: z.string().uuid().nullable(),
        serialId: z.string().uuid().nullable(),
        qtyMilli: z.number().int().safe(),
        latestDate: calendarDaySchema.nullable(),
      }),
    ),
    issues: z.array(z.object({ code: z.string(), message: z.string() })),
    canPost: z.boolean(),
    warnings: z.array(z.string()),
  })
  .strict();
export type PreviewInvoiceInput = z.input<typeof previewInvoiceSchema>;
export type PreviewInvoiceResponse = z.infer<typeof previewInvoiceResponseSchema>;
