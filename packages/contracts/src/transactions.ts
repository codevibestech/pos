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
const base = z
  .object({
    id,
    mutationId: id,
    partyId: id,
    number: z.string().trim().min(1).max(40),
    date: calendarDaySchema,
    note: z.string().trim().max(4000).default(""),
  })
  .strict();
export const transactionPaymentSchema = z
  .object({
    amountPaise: paise.refine((value) => value > 0),
    mode: z.enum(["cash", "bank", "upi", "cheque"]),
    bankAccountId: id.nullable().default(null),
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
    godownId: godownIdSchema,
    batchId: id.nullable().default(null),
    qtyMilli: qty,
  })
  .strict();
const stockAllocations = z.array(transactionStockAllocationSchema).min(1).max(50).optional();

export const transactionLineInputSchema = z
  .object({
    id,
    itemId: id,
    qtyMilli: qty,
    stockAllocations,
    serialSelections: serialSelectionsSchema.optional(),
    sellingUnit: z
      .string()
      .trim()
      .min(1)
      .max(16)
      .optional()
      .describe(
        "Unit for quantity and rate. Omit for the primary unit. Stock allocations always use primary-unit thousandths.",
      ),
    ratePaise: paise,
    gstRateBp: z.number().int().min(0).max(10000),
    cessRateBp: z.number().int().min(0).max(10000).default(0),
    discountPaise: paise.default(0),
    rateIsInclusive: z.boolean().default(false),
  })
  .strict();
export const createTransactionSchema = base
  .extend({
    kind: z.enum(["sale", "purchase"]),
    supplyType: z.enum(["intra", "inter"]),
    dueDate: calendarDaySchema.nullable().default(null),
    shippingAddressId: id.nullable().optional(),
    roundOff: z.boolean().default(false),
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
    lines: z.array(transactionLineInputSchema).min(1).max(500),
    payments: z.array(transactionPaymentSchema).max(10).default([]),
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
    sourceId: id,
    lines: z
      .array(
        z
          .object({
            id,
            sourceLineId: id,
            qtyMilli: qty,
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
    date: calendarDaySchema.optional(),
    allocations: z.array(paymentAllocationInputSchema).min(1).max(500),
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.allocations.map((row) => row.transactionId)).size === value.allocations.length,
    "Allocation targets must be unique",
  );
export const createTransactionPaymentSchema = base
  .extend({
    kind: z.enum(["payment-in", "payment-out"]),
    payments: z.array(transactionPaymentSchema).min(1).max(10),
    allocations: z.array(paymentAllocationInputSchema).max(500).default([]),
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
    date: calendarDaySchema,
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();
const taxFields = {
  grossPaise: paise,
  discountPaise: paise,
  taxablePaise: paise,
  cgstPaise: paise,
  sgstPaise: paise,
  igstPaise: paise,
  cessPaise: paise,
  totalPaise: paise,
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
    nameSnapshot: z.string(),
    hsnSnapshot: z.string().nullable(),
    unitSnapshot: z.string(),
    primaryUnitSnapshot: z.string().optional(),
    primaryQtyPerUnitMilli: qty.optional(),
    stockQtyMilli: qty.optional(),
    sourceLineId: id.nullable(),
    ...taxFields,
  })
  .strict();
export const postedTransactionSchema = z
  .object({
    id,
    version: z.number().int().min(1).max(1000000).default(1),
    businessId: id,
    createdByUserId: id,
    deviceId: id.nullable(),
    kind: transactionKindSchema,
    number: z.string(),
    date: calendarDaySchema,
    partyId: id,
    partyNameSnapshot: z.string(),
    partyGstinSnapshot: z.string().nullable(),
    partyAddressSnapshot: z.string().nullable(),
    shippingAddressId: id.nullable().optional(),
    shippingAddressSnapshot: partyShippingAddressSchema.nullable().optional(),
    dueDate: calendarDaySchema.nullable(),
    supplyType: z.enum(["intra", "inter"]).nullable(),
    sourceId: id.nullable(),
    note: z.string(),
    lines: z.array(postedTransactionLineSchema),
    payments: z.array(transactionPaymentSchema),
    pricing: transactionPricingSchema.optional(),
    totals: z
      .object({
        taxablePaise: paise,
        cgstPaise: paise,
        sgstPaise: paise,
        igstPaise: paise,
        cessPaise: paise,
        subTotalPaise: paise,
        roundOffPaise: signedPaise,
        totalPaise: paise,
      })
      .strict(),
    balanceEffectPaise: signedPaise,
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();
export const transactionCancellationSchema = z
  .object({ id, date: calendarDaySchema, reason: z.string() })
  .strict();
export const transactionStatusSchema = z.enum(["unpaid", "partial", "paid", "cancelled", "posted"]);
export const transactionResponseSchema = z
  .object({
    transaction: postedTransactionSchema,
    cancellation: transactionCancellationSchema.nullable(),
    settledPaise: paise,
    remainingPaise: paise,
    unallocatedPaise: paise,
    isOverdue: z.boolean(),
    status: transactionStatusSchema,
  })
  .strict();
export const transactionsQuerySchema = z
  .object({
    partyId: id.optional(),
    kind: transactionKindSchema.optional(),
    search: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .optional()
      .describe("Literal case-insensitive substring of document number or saved party name."),
    status: transactionStatusSchema.optional(),
    overdue: z
      .enum(["true", "false"])
      .optional()
      .describe("Current overdue state; uses the server's India calendar date."),
    sortBy: z
      .enum(["date", "number", "partyName", "totalPaise", "remainingPaise", "dueDate"])
      .default("date"),
    sortDirection: z.enum(["asc", "desc"]).default("desc"),
    startDate: calendarDaySchema.optional(),
    endDate: calendarDaySchema.optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    perPage: z.coerce.number().int().min(1).max(100).default(25),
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
    transactions: z.array(transactionResponseSchema),
    summary: transactionListSummarySchema,
    totalCount: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    perPage: z.number().int().positive(),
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
