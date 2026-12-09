import { z } from "zod";
import { calendarDaySchema } from "./payment-preview.ts";
import { uuidSchema } from "./primitives.ts";

/**
 * Cash & Bank ledger (DWP-040). Statements and balances are derived from bank
 * openings, payments on posted documents (with a reversal on cancellation) and the
 * append-only entries below. Nothing here stores a balance.
 */
export const CASH_IN_HAND = "cash" as const;
const id = uuidSchema.toLowerCase();
export const cashBankAccountKeySchema = z
  .union([z.literal(CASH_IN_HAND), id])
  .describe('"cash" for Cash in hand, otherwise a bank account ID of the selected business.');
export type CashBankAccountKey = z.infer<typeof cashBankAccountKeySchema>;
export const cashBankEntryKindSchema = z
  .enum(["cash-opening", "opening-correction", "add", "reduce", "transfer"])
  .describe(
    "cash-opening: the one starting amount of Cash in hand. opening-correction: signed difference to an account's opening, dated on that opening's date. add/reduce: money added to or taken from one account. transfer: money moved between two accounts.",
  );
export type CashBankEntryKind = z.infer<typeof cashBankEntryKindSchema>;
const remarks = z.string().trim().max(1000).default("").describe("Optional remarks, up to 1000 characters.");
const amount = z
  .number()
  .int()
  .safe()
  .describe("Paise. Positive for add, reduce and transfer; signed (may be negative) for an opening or opening correction.");

const entryShape = z
  .object({
    kind: cashBankEntryKindSchema,
    account: cashBankAccountKeySchema.describe("The account this entry changes; the source of a transfer."),
    toAccount: cashBankAccountKeySchema.nullable().default(null).describe("Transfer destination; null for every other kind."),
    amountPaise: amount,
    date: calendarDaySchema.describe("Entry date YYYY-MM-DD (India calendar), today or earlier."),
    remarks,
  })
  .strict();
type EntryShape = z.output<typeof entryShape>;
export function checkCashBankEntryShape(value: EntryShape, ctx: z.RefinementCtx) {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (value.kind === "transfer") {
    if (value.toAccount === null) issue("toAccount", "Choose the account to transfer to.");
    else if (value.toAccount === value.account) issue("toAccount", "Choose a different account to transfer to.");
  } else if (value.toAccount !== null) issue("toAccount", "Only a transfer has a destination account.");
  if (["add", "reduce", "transfer"].includes(value.kind) && value.amountPaise <= 0)
    issue("amountPaise", "Enter an amount greater than zero.");
  if (value.kind === "opening-correction" && value.amountPaise === 0) issue("amountPaise", "Enter the correction amount.");
  if (value.kind === "cash-opening" && value.account !== CASH_IN_HAND) issue("account", "Only Cash in hand has a cash opening.");
}
export const createCashBankEntrySchema = entryShape
  .extend({ id: id.describe("Client-generated UUIDv7 for the entry."), mutationId: id.describe("Client-generated UUIDv7 for safe retries.") })
  .strict()
  .superRefine(checkCashBankEntryShape);
export type CreateCashBankEntryInput = z.input<typeof createCashBankEntrySchema>;
export const cashBankEntrySchema = entryShape
  .extend({
    id: uuidSchema,
    createdAt: z.string().datetime({ offset: true }).describe("Time the entry was saved."),
    createdByUserId: uuidSchema.describe("Owner who recorded the entry."),
  })
  .strict()
  .superRefine(checkCashBankEntryShape);
export type CashBankEntry = z.output<typeof cashBankEntrySchema>;
export const cashBankCommandOperations = ["cash-bank.entry"] as const;
export function isCashBankCommand(operation: string) {
  return (cashBankCommandOperations as readonly string[]).includes(operation);
}
export const cashBankEntryResponseSchema = z.object({ entry: cashBankEntrySchema }).strict();

export const cashBankRowTypeSchema = z
  .enum([
    "opening", "opening-correction", "add", "reduce", "transfer-in", "transfer-out",
    "sale", "purchase", "payment-in", "payment-out", "cancelled",
  ])
  .describe("What produced the row. cancelled reverses a payment of a document cancelled on that date.");
export const cashBankRowSchema = z
  .object({
    id: z.string().describe("Row identity; stable for the same source fact."),
    sourceId: uuidSchema.describe("The cash/bank entry, bank account opening or posted document behind the row."),
    type: cashBankRowTypeSchema,
    date: calendarDaySchema,
    number: z.string().nullable().describe("Document number for sale, purchase, payments and their cancellation; otherwise null."),
    partyName: z.string().nullable().describe("Party snapshot of the document; null for entries and openings."),
    mode: z.enum(["cash", "bank", "upi", "cheque"]).nullable().describe("Payment mode recorded on the document; null otherwise."),
    receivedPaise: z.number().int().safe().nonnegative(),
    paidPaise: z.number().int().safe().nonnegative(),
    balancePaise: z.number().int().safe().describe("Running balance after this row, including every earlier fact."),
    remarks: z.string(),
  })
  .strict();
export type CashBankRow = z.infer<typeof cashBankRowSchema>;
export const cashBankStatementQuerySchema = z
  .object({
    account: cashBankAccountKeySchema,
    from: calendarDaySchema.optional().describe("First day, inclusive. Earlier facts form the opening balance."),
    to: calendarDaySchema.optional().describe("Last day, inclusive."),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, { path: ["to"], message: "Choose an end date on or after the start date." });
export type CashBankStatementInput = z.input<typeof cashBankStatementQuerySchema>;
export const cashBankStatementSchema = z
  .object({
    account: cashBankAccountKeySchema,
    from: calendarDaySchema.nullable(),
    to: calendarDaySchema.nullable(),
    openingBalancePaise: z.number().int().safe().describe("Balance from every fact dated before from (0 without from)."),
    rows: z.array(cashBankRowSchema),
    receivedPaise: z.number().int().safe().nonnegative(),
    paidPaise: z.number().int().safe().nonnegative(),
    closingBalancePaise: z.number().int().safe(),
  })
  .strict();
export type CashBankStatement = z.infer<typeof cashBankStatementSchema>;
export const cashBankSummarySchema = z
  .object({
    accounts: z
      .array(
        z
          .object({
            account: cashBankAccountKeySchema,
            name: z.string().describe('"Cash in hand" or the bank account name.'),
            archived: z.boolean(),
            balancePaise: z.number().int().safe(),
            openingDate: calendarDaySchema.nullable().describe("Date of this account's opening, which an opening correction must use; null without one."),
          })
          .strict(),
      )
      .describe("Cash in hand first, then bank accounts by name, including archived ones."),
    totalPaise: z.number().int().safe().describe("Sum of every account balance."),
  })
  .strict();
export type CashBankSummary = z.infer<typeof cashBankSummarySchema>;
