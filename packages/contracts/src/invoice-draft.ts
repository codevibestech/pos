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
  ratePaise: transactionLineInputSchema.shape.ratePaise
    .optional()
    .describe("Price per selling unit in paise. Omit to resolve the applicable catalogue price."),
  gstRateBp: transactionLineInputSchema.shape.gstRateBp
    .optional()
    .describe("GST rate in basis points. Omit to use the saved item GST rate. 1800 means 18%."),
  cessRateBp: z
    .number()
    .int()
    .min(0)
    .max(10000)
    .optional()
    .describe("Cess rate in basis points. Omit to use the saved item cess rate."),
  discountPaise: z
    .number()
    .int()
    .nonnegative()
    .safe()
    .optional()
    .describe("Line discount in paise. Omit to use the applicable sales discount or zero."),
  rateIsInclusive: z
    .boolean()
    .optional()
    .describe("Whether the entered rate includes tax. Omit to use the resolved price setting."),
});
export const previewInvoiceSchema = createTransactionSchema
  .innerType()
  .omit({ mutationId: true, number: true })
  .extend({
    supplyType: createTransactionSchema
      .innerType()
      .shape.supplyType.optional()
      .describe(
        "Use `intra` for the same state (CGST + SGST) or `inter` for different states (IGST). " +
          "Omit to let the server compare the saved business and party states. If either state is missing, " +
          "the preview uses `intra` provisionally and returns `supply_type_required`. Select the correct value and preview again.",
      ),
    lines: z.array(invoiceDraftLineSchema).min(1).max(500),
  })
  .strict();
export const previewInvoiceResponseSchema = z
  .object({
    input: createTransactionSchema
      .innerType()
      .omit({ mutationId: true, number: true })
      .describe(
        "Resolved posting payload. When canPost is true, add the client-assigned number and mutationId to post it.",
      ),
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
    issues: z
      .array(z.object({ code: z.string(), message: z.string() }))
      .describe(
        "Blocking issues the frontend can show to the user. It can use code to choose a field or action.",
      ),
    canPost: z
      .boolean()
      .describe(
        "True when the preview found no blocking issues. Posting checks the latest data again.",
      ),
    warnings: z.array(z.string()).describe("Advisory messages to show alongside the preview."),
  })
  .strict();
export type PreviewInvoiceInput = z.input<typeof previewInvoiceSchema>;
export type PreviewInvoiceResponse = z.infer<typeof previewInvoiceResponseSchema>;
