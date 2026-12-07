import { z } from "zod";
import { serialSelectionsSchema } from "./item-serials.ts";
import { godownIdSchema } from "./inventory.ts";
import { itemBatchSchema, itemTypeSchema } from "./items.ts";
import { calendarDaySchema } from "./payment-preview.ts";
import { partyShippingAddressSchema } from "./parties.ts";
import { uuidSchema } from "./primitives.ts";
import {
  transactionInvoiceDiscountSchema,
  transactionInvoiceChargeSchema,
  transactionLinePricingSchema,
  transactionPricingSchema,
} from "./invoice-pricing.ts";

const id = uuidSchema.transform((value) => value.toLowerCase());
const paise = z.number().int().nonnegative().safe();
const signedPaise = z.number().int().safe();
const qty = z.number().int().positive().safe();
export const transactionKindSchema = z.enum([
  "sale",
  "purchase",
  "sales-return",
  "purchase-return",
  "payment-in",
  "payment-out",
]);
const supplyType = z.enum(["intra", "inter"]);
const supplyTypeMeaning =
  "GST split for an invoice. Use `intra` when the saved business and party are in the same state (CGST + SGST), or `inter` when they are in different states (IGST).";
const base = z
  .object({
    id: id.describe("Client-generated UUID for the new document. Keep it the same on retries."),
    mutationId: id.describe(
      "Client-generated UUID for this write. Reuse it only when retrying the same payload.",
    ),
    partyId: id.describe("ID of the active customer or supplier in the selected business."),
    number: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .describe(
        "Client-assigned document number. Use the registered device series for invoices and returns.",
      ),
    date: calendarDaySchema.describe("Document date in YYYY-MM-DD using the India calendar."),
    note: z
      .string()
      .trim()
      .max(4000)
      .default("")
      .describe("Optional document note. Defaults to an empty string."),
  })
  .strict();
export const transactionPaymentSchema = z
  .object({
    amountPaise: paise
      .refine((value) => value > 0)
      .describe("Positive amount in paise for this part of the payment."),
    mode: z
      .enum(["cash", "bank", "upi", "cheque"])
      .describe("How the payment was received or paid. This records bookkeeping information."),
    bankAccountId: id
      .nullable()
      .default(null)
      .describe(
        "Use null for cash. Bank, UPI and cheque require an active bank account in the selected business.",
      ),
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.mode === "cash") !== (value.bankAccountId === null))
      ctx.addIssue({
        code: "custom",
        path: ["bankAccountId"],
        message: "Cash has no bank account; other modes require an active business bank account",
      });
  });
export const transactionStockAllocationSchema = z
  .object({
    godownId: godownIdSchema.describe(
      "Stock location for this portion of the line. Use the inventory godown ID.",
    ),
    batchId: id
      .nullable()
      .default(null)
      .describe("Batch being moved, or null for stock without batch tracking."),
    qtyMilli: qty.describe("Positive quantity in thousandths of the primary stock unit."),
  })
  .strict();
const stockAllocations = z.array(transactionStockAllocationSchema).min(1).max(50).optional();

export const transactionLineInputSchema = z
  .object({
    id: id.describe(
      "Client-generated UUID for this invoice line. Line IDs must be unique within the invoice.",
    ),
    itemId: id.describe(
      "ID of the active product or service from the selected business catalogue.",
    ),
    qtyMilli: qty.describe(
      "Quantity in thousandths of the selling unit. For example, 1.5 units is 1500.",
    ),
    stockAllocations: stockAllocations.describe(
      "Stock locations and quantities for products. The total must match the line quantity converted to the primary unit.",
    ),
    serialSelections: serialSelectionsSchema
      .optional()
      .describe("Selected serial and location pairs for items tracked by serial number."),
    sellingUnit: z
      .string()
      .trim()
      .min(1)
      .max(16)
      .optional()
      .describe(
        "Unit for quantity and rate. Omit for the primary unit. Stock allocations always use primary-unit thousandths.",
      ),
    ratePaise: paise.describe("Price per selling unit in paise."),
    gstRateBp: z
      .number()
      .int()
      .min(0)
      .max(10000)
      .describe("GST rate in basis points. Send 1800 for 18%."),
    cessRateBp: z
      .number()
      .int()
      .min(0)
      .max(10000)
      .default(0)
      .describe("Cess rate in basis points. Defaults to zero when posting."),
    discountPaise: paise
      .default(0)
      .describe("Discount for the entire line in paise. Defaults to zero when posting."),
    rateIsInclusive: z
      .boolean()
      .default(false)
      .describe(
        "True if ratePaise already includes GST and cess. Inclusive line tax is split from the discounted price, keeping the line total exact before any invoice-level adjustments. Defaults to false when posting.",
      ),
  })
  .strict();
export const createTransactionSchema = base
  .extend({
    kind: z
      .enum(["sale", "purchase"])
      .describe("Use sale when billing a customer and purchase when recording a supplier invoice."),
    supplyType: supplyType.describe(
      supplyTypeMeaning +
        " Required when posting. Copy the resolved value from a preview that can be posted, or send the correct value explicitly. If both states are saved, a conflicting value returns HTTP 400.",
    ),
    dueDate: calendarDaySchema
      .nullable()
      .default(null)
      .describe(
        "Optional payment due date in YYYY-MM-DD. Must be on or after the document date. Null means no due date.",
      ),
    shippingAddressId: id
      .nullable()
      .optional()
      .describe(
        "ID of a saved shipping address for the party. Omit to use the saved default, or send null to use the billing address.",
      ),
    roundOff: z
      .boolean()
      .default(false)
      .describe(
        "Turn on automatic rounding to a whole rupee. Do not combine it with manualRoundOffPaise.",
      ),
    invoiceDiscount: transactionInvoiceDiscountSchema
      .optional()
      .describe(
        "Before-tax discounts apply to item taxable values and require zero item discounts. After-tax discounts include charges and leave GST unchanged.",
      ),
    additionalCharges: z
      .array(transactionInvoiceChargeSchema)
      .max(20)
      .optional()
      .describe(
        "Named, tax-exclusive invoice charges. Stored charge shares are proportionally refunded with linked returns.",
      ),
    manualRoundOffPaise: z
      .number()
      .int()
      .min(-99)
      .max(99)
      .optional()
      .describe("Signed paise adjustment; mutually exclusive with automatic roundOff."),
    lines: z
      .array(transactionLineInputSchema)
      .min(1)
      .max(500)
      .describe("Items and services included in the invoice. Send between 1 and 500 lines."),
    payments: z
      .array(transactionPaymentSchema)
      .max(10)
      .default([])
      .describe(
        "Payments collected or made when posting the invoice. Omit for no initial payment. The sum cannot exceed the invoice total.",
      ),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (new Set(value.lines.map((line) => line.id)).size !== value.lines.length)
      ctx.addIssue({ code: "custom", path: ["lines"], message: "Line IDs must be unique" });
    if (value.roundOff && value.manualRoundOffPaise !== undefined)
      ctx.addIssue({
        code: "custom",
        path: ["manualRoundOffPaise"],
        message: "Choose automatic or manual round off",
      });
    if (
      value.additionalCharges &&
      new Set(value.additionalCharges.map((row) => row.id)).size !== value.additionalCharges.length
    )
      ctx.addIssue({
        code: "custom",
        path: ["additionalCharges"],
        message: "Charge IDs must be unique",
      });
    if (
      value.invoiceDiscount?.timing === "before-tax" &&
      value.lines.some((line) => line.discountPaise !== 0)
    )
      ctx.addIssue({
        code: "custom",
        path: ["invoiceDiscount"],
        message: "Before-tax invoice discount requires zero item discounts",
      });
    if (value.dueDate && value.dueDate < value.date)
      ctx.addIssue({
        code: "custom",
        path: ["dueDate"],
        message: "Due date cannot precede invoice date",
      });
  });
export const createTransactionReturnSchema = base
  .omit({ partyId: true })
  .extend({
    sourceId: id.describe("ID of the original invoice being returned."),
    lines: z
      .array(
        z
          .object({
            id,
            sourceLineId: id.describe("ID of the line on the original invoice."),
            qtyMilli: qty.describe(
              "Quantity to return in thousandths of the original selling unit.",
            ),
            stockAllocations,
            serialSelections: serialSelectionsSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict()
  .superRefine((value, ctx) => {
    for (const key of ["id", "sourceLineId"] as const)
      if (new Set(value.lines.map((line) => line[key])).size !== value.lines.length)
        ctx.addIssue({
          code: "custom",
          path: ["lines"],
          message: "Return line IDs and source line IDs must be unique",
        });
  });
export const paymentAllocationInputSchema = z
  .object({ transactionId: id, amountPaise: paise.refine((value) => value > 0) })
  .strict();
export const allocatePaymentSchema = z
  .object({
    mutationId: id,
    date: calendarDaySchema
      .optional()
      .describe(
        "Effective date in YYYY-MM-DD. Omit to use the server\u2019s current India calendar date.",
      ),
    allocations: z
      .array(paymentAllocationInputSchema)
      .min(1)
      .max(500)
      .describe("Invoice IDs and amounts to apply from the payment. Each invoice can appear once."),
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.allocations.map((row) => row.transactionId)).size === value.allocations.length,
    "Allocation targets must be unique",
  );
export const createTransactionPaymentSchema = base
  .extend({
    kind: z
      .enum(["payment-in", "payment-out"])
      .describe(
        "Use payment-in for money received from a customer, or payment-out for money paid to a supplier.",
      ),
    payments: z
      .array(transactionPaymentSchema)
      .min(1)
      .max(10)
      .describe("One or more components that add up to the total amount received or paid."),
    allocations: z
      .array(paymentAllocationInputSchema)
      .max(500)
      .default([])
      .describe(
        "Optional invoice allocations. Any part of the payment not allocated remains available as an advance.",
      ),
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.allocations.map((row) => row.transactionId)).size === value.allocations.length,
    "Allocation targets must be unique",
  );
export const cancelTransactionSchema = z
  .object({
    id,
    mutationId: id,
    date: calendarDaySchema.describe("Effective date of the cancellation in YYYY-MM-DD."),
    reason: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .describe("Reason for cancelling the posted document."),
  })
  .strict();
const taxFields = {
  grossPaise: paise.describe("Line amount before discounts and tax in paise."),
  discountPaise: paise,
  taxablePaise: paise.describe("Amount on which GST is calculated, in paise."),
  cgstPaise: paise.describe("Central GST in paise for intra-state supply."),
  sgstPaise: paise.describe("State GST in paise for intra-state supply."),
  igstPaise: paise.describe("Integrated GST in paise for inter-state supply."),
  cessPaise: paise.describe("GST compensation cess in paise."),
  totalPaise: paise.describe("Final line amount in paise."),
};
export const postedTransactionLineSchema = transactionLineInputSchema
  .extend({
    serialNumbersSnapshot: z
      .array(z.object({ serialId: id, number: z.string() }).strict())
      .optional(),
    batchSnapshots: z
      .array(
        itemBatchSchema
          .pick({
            number: true,
            manufacturedOn: true,
            expiresOn: true,
            salePricePaise: true,
            purchasePricePaise: true,
            salePriceIncludesTax: true,
            purchasePriceIncludesTax: true,
          })
          .extend({ batchId: id }),
      )
      .optional(),
    pricing: transactionLinePricingSchema.optional(),
    itemTypeSnapshot: itemTypeSchema.optional(),
    nameSnapshot: z.string().describe("Item name saved when the invoice was posted."),
    hsnSnapshot: z.string().nullable().describe("Saved HSN or SAC code, or null if none was set."),
    unitSnapshot: z.string().describe("Selling unit used on the posted line."),
    primaryUnitSnapshot: z
      .string()
      .optional()
      .describe("Primary stock unit saved for this line, when present."),
    primaryQtyPerUnitMilli: qty
      .optional()
      .describe("Quantity of the primary unit in one selling unit, scaled by 1,000."),
    stockQtyMilli: qty
      .optional()
      .describe("Line stock quantity in thousandths of the primary unit."),
    sourceLineId: id
      .nullable()
      .describe("Original invoice line ID for a linked return. Null for original invoice lines."),
    ...taxFields,
  })
  .strict();
export const postedTransactionSchema = z
  .object({
    id,
    version: z
      .number()
      .int()
      .min(1)
      .max(1000000)
      .default(1)
      .describe("Current document version. Use it as baseVersion when revising an invoice."),
    businessId: id.describe("ID of the business that owns the document."),
    createdByUserId: id.describe("ID of the account that posted the original document."),
    deviceId: id.nullable().describe("Registered device ID, or null when no device is associated."),
    kind: transactionKindSchema.describe(
      "Type of document. Sales and purchases are invoices, returns link to an invoice, and payment-in and payment-out record money movement.",
    ),
    number: z.string().describe("Saved document number displayed to the user."),
    date: calendarDaySchema.describe("Saved document date in YYYY-MM-DD using the India calendar."),
    partyId: id.describe("ID of the customer or supplier associated with the document."),
    partyNameSnapshot: z.string().describe("Party name captured at posting time."),
    partyGstinSnapshot: z
      .string()
      .nullable()
      .describe("Party GSTIN captured at posting time, or null."),
    partyAddressSnapshot: z
      .string()
      .nullable()
      .describe("Billing address captured at posting time, or null."),
    shippingAddressId: id
      .nullable()
      .optional()
      .describe("Saved shipping address ID, or null when billing details were used."),
    shippingAddressSnapshot: partyShippingAddressSchema
      .nullable()
      .optional()
      .describe(
        "Shipping address captured at posting time, or null when billing details were used.",
      ),
    dueDate: calendarDaySchema
      .nullable()
      .describe("Payment due date, or null when no due date was set."),
    supplyType: supplyType
      .nullable()
      .describe(
        supplyTypeMeaning +
          " Returns use the original invoice's value. Standalone payments return null.",
      ),
    sourceId: id.nullable().describe("Original posted invoice ID for a linked return, or null."),
    note: z.string().describe("Saved document note."),
    lines: z
      .array(postedTransactionLineSchema)
      .describe("Saved product and service lines. Standalone payments have no invoice lines."),
    payments: z
      .array(transactionPaymentSchema)
      .describe("Payment components recorded with this document."),
    pricing: transactionPricingSchema
      .optional()
      .describe("Saved invoice-level discount, charge and rounding details, when present."),
    totals: z
      .object({
        taxablePaise: paise,
        cgstPaise: paise,
        sgstPaise: paise,
        igstPaise: paise,
        cessPaise: paise,
        subTotalPaise: paise.describe("Total before the rounding adjustment, in paise."),
        roundOffPaise: signedPaise.describe("Signed adjustment applied to the subtotal, in paise."),
        totalPaise: paise,
      })
      .strict(),
    balanceEffectPaise: signedPaise.describe(
      "Signed effect on the party balance in paise. Positive increases receivables and negative increases payables.",
    ),
    createdAt: z
      .string()
      .datetime({ offset: true })
      .describe("Time the server saved the original document, in ISO 8601."),
  })
  .strict();
export const transactionCancellationSchema = z
  .object({ id, date: calendarDaySchema, reason: z.string() })
  .strict();
export const transactionStatusSchema = z.enum(["unpaid", "partial", "paid", "cancelled", "posted"]);
export const transactionResponseSchema = z
  .object({
    transaction: postedTransactionSchema.describe(
      "Posted document with saved party, item, price and tax details.",
    ),
    cancellation: transactionCancellationSchema
      .nullable()
      .describe("Cancellation details, or null while the document is active."),
    settledPaise: paise.describe(
      "Amount settled on an invoice in paise, including initial payments, applied payments and linked returns.",
    ),
    remainingPaise: paise.describe("Unsettled invoice amount in paise."),
    unallocatedPaise: paise.describe(
      "Amount of a standalone payment still available to apply to invoices, in paise.",
    ),
    isOverdue: z
      .boolean()
      .describe(
        "Whether the invoice has a remaining balance and its due date has passed in India.",
      ),
    status: transactionStatusSchema.describe(
      "Unpaid, partial or paid for invoices. Posted for active returns and standalone payments. Cancelled for reversed documents.",
    ),
  })
  .strict();
export const transactionsQuerySchema = z
  .object({
    partyId: id.optional().describe("Show transactions for this customer or supplier ID."),
    kind: transactionKindSchema.optional().describe("Filter by document type."),
    search: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .optional()
      .describe("Literal case-insensitive substring of document number or saved party name."),
    status: transactionStatusSchema
      .optional()
      .describe("Filter by the current settlement or cancellation status."),
    overdue: z
      .enum(["true", "false"])
      .optional()
      .describe("Current overdue state; uses the server's India calendar date."),
    sortBy: z
      .enum(["date", "number", "partyName", "totalPaise", "remainingPaise", "dueDate"])
      .default("date"),
    sortDirection: z
      .enum(["asc", "desc"])
      .default("desc")
      .describe("Use asc for ascending order or desc for descending order."),
    startDate: calendarDaySchema
      .optional()
      .describe("First document date to include, in YYYY-MM-DD."),
    endDate: calendarDaySchema.optional().describe("Last document date to include, in YYYY-MM-DD."),
    page: z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .default(1)
      .describe("Page number, starting at 1."),
    perPage: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(25)
      .describe("Number of documents per page."),
  })
  .strict()
  .refine(
    (value) => !value.startDate || !value.endDate || value.startDate <= value.endDate,
    "Invalid date range",
  );
export const transactionListSummarySchema = z
  .object({
    activeCount: z.number().int().nonnegative(),
    cancelledCount: z.number().int().nonnegative(),
    totalPaise: paise.describe(
      "Total of active matching documents, before pagination. Use kind=sale for sales totals.",
    ),
    settledPaise: paise.describe(
      "Invoice settlement including initial payments, active allocations and linked returns; not cash receipts.",
    ),
    remainingPaise: paise,
    overduePaise: paise,
    cancelledTotalPaise: paise,
  })
  .strict();
export const transactionsResponseSchema = z
  .object({
    transactions: z
      .array(transactionResponseSchema)
      .describe("Transaction results for the requested page."),
    summary: transactionListSummarySchema.describe(
      "Aggregate figures for all matching transactions across pages.",
    ),
    totalCount: z
      .number()
      .int()
      .nonnegative()
      .describe("Number of matching transactions across pages."),
    page: z.number().int().positive().describe("Page number returned."),
    perPage: z.number().int().positive().describe("Page size used for this result."),
  })
  .strict();
export const partyBalanceQuerySchema = z
  .object({ asOfDate: calendarDaySchema.optional() })
  .strict();
export const partyBalanceResponseSchema = z
  .object({
    partyId: id,
    asOfDate: calendarDaySchema,
    balancePaise: signedPaise,
    receivablePaise: paise,
    payablePaise: paise,
  })
  .strict();
export const paymentAllocationResponseSchema = z
  .object({ paymentId: id, allocatedPaise: paise, unallocatedPaise: paise })
  .strict();
export type CreateTransactionInput = z.input<typeof createTransactionSchema>;
export type CreateTransactionReturnInput = z.input<typeof createTransactionReturnSchema>;
export type CreateTransactionPaymentInput = z.input<typeof createTransactionPaymentSchema>;
export type AllocatePaymentInput = z.input<typeof allocatePaymentSchema>;
export type CancelTransactionInput = z.input<typeof cancelTransactionSchema>;
export type PostedTransaction = z.infer<typeof postedTransactionSchema>;
export type PostedTransactionLine = z.infer<typeof postedTransactionLineSchema>;
export type TransactionsQuery = z.input<typeof transactionsQuerySchema>;
export type TransactionsResponse = z.infer<typeof transactionsResponseSchema>;
export type PartyBalanceQuery = z.input<typeof partyBalanceQuerySchema>;

export const partyLedgerQuerySchema = z
  .object({
    startDate: calendarDaySchema.optional(),
    endDate: calendarDaySchema.optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    perPage: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict()
  .refine(
    (value) => !value.startDate || !value.endDate || value.startDate <= value.endDate,
    "Invalid ledger date range",
  );
export const partyLedgerResponseSchema = z
  .object({
    partyId: id,
    startDate: calendarDaySchema,
    endDate: calendarDaySchema,
    openingBalancePaise: signedPaise,
    closingBalancePaise: signedPaise,
    entries: z.array(
      z
        .object({
          id,
          date: calendarDaySchema,
          kind: z.string(),
          referenceId: id.nullable(),
          note: z.string().nullable(),
          amountPaise: signedPaise,
          runningBalancePaise: signedPaise,
        })
        .strict(),
    ),
    totalCount: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    perPage: z.number().int().positive(),
  })
  .strict();
export type PartyLedgerQuery = z.input<typeof partyLedgerQuerySchema>;

/** Replace editable contents; immutable invoice identity comes from the route. */
export const reviseInvoiceSchema = z
  .object({
    id,
    mutationId: id,
    baseVersion: z.number().int().min(1).max(999999),
    effectiveDate: calendarDaySchema,
    reason: z.string().trim().min(1).max(500),
    invoice: createTransactionSchema
      .innerType()
      .omit({
        id: true,
        mutationId: true,
        number: true,
        date: true,
        partyId: true,
        kind: true,
        payments: true,
      })
      .strict()
      .describe(
        "Full replacement of editable fields; omitted defaulted fields reset. Preserve existing values in the draft when editing.",
      ),
  })
  .strict();
export const invoiceHistoryQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    perPage: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();
export const invoiceHistoryResponseSchema = z
  .object({
    transactionId: id,
    currentVersion: z.number().int().positive(),
    page: z.number().int().positive(),
    perPage: z.number().int().positive(),
    totalCount: z.number().int().positive(),
    revisions: z.array(
      z
        .object({
          id,
          version: z.number().int().positive(),
          effectiveDate: calendarDaySchema,
          reason: z.string(),
          actorId: id,
          createdAt: z.string().datetime({ offset: true }),
          transaction: postedTransactionSchema,
        })
        .strict(),
    ),
  })
  .strict();
export type ReviseInvoiceInput = z.input<typeof reviseInvoiceSchema>;
export type InvoiceHistoryQuery = z.input<typeof invoiceHistoryQuerySchema>;
