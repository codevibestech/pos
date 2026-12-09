import { z } from "zod";
import { uuidSchema } from "./primitives.ts";
import { businessProfileSchema } from "./businesses.ts";
import { invoiceSettingsSchema } from "./invoice-settings.ts";
import { bankAccountSchema } from "./bank-accounts.ts";
import { previewInvoiceSchema } from "./invoice-draft.ts";
import {
  createTransactionSchema,
  createTransactionPaymentSchema,
  createTransactionReturnSchema,
  cancelTransactionSchema,
  reviseInvoiceSchema,
  allocatePaymentSchema,
  postedTransactionSchema,
} from "./transactions.ts";
import { canonicalJson } from "./canonical-json.ts";

export const financialCommandOperations = [
  "transaction.create",
  "transaction.payment",
  "transaction.return",
  "transaction.allocate",
  "transaction.cancel",
  "invoice.revise",
] as const;
export const financialCommandOperationSchema = z.enum(financialCommandOperations);
export const isFinancialCommand = (
  operation: string,
): operation is (typeof financialCommandOperations)[number] =>
  financialCommandOperationSchema.safeParse(operation).success;
export const financialIntentSchema = z.discriminatedUnion("operation", [
  z
    .object({
      operation: z.literal("invoice.issue"),
      input: previewInvoiceSchema.extend({ mutationId: uuidSchema }),
    })
    .strict(),
  z
    .object({
      operation: z.literal("payment.issue"),
      input: createTransactionPaymentSchema.innerType().omit({ number: true }),
    })
    .strict(),
  z
    .object({
      operation: z.literal("return.issue"),
      input: createTransactionReturnSchema.innerType().omit({ number: true }),
    })
    .strict(),
  z
    .object({
      operation: z.literal("invoice.revise"),
      transactionId: uuidSchema,
      input: reviseInvoiceSchema,
    })
    .strict(),
  z
    .object({
      operation: z.literal("transaction.cancel"),
      transactionId: uuidSchema,
      input: cancelTransactionSchema,
    })
    .strict(),
  z
    .object({
      operation: z.literal("payment.allocate"),
      transactionId: uuidSchema,
      input: allocatePaymentSchema.innerType(),
    })
    .strict(),
]);
export type FinancialIntent = z.infer<typeof financialIntentSchema>;
export type FinancialIntentInput = z.input<typeof financialIntentSchema>;
export const financialIssueSchema = z
  .object({
    id: uuidSchema.describe(
      "Immutable event UUID: document ID for issue, correction/cancellation ID for those actions, original mutation ID for allocation. Preserve across owner-reviewed retry.",
    ),
    operation: financialCommandOperationSchema,
    issuedAt: z
      .string()
      .datetime()
      .describe(
        "Client issuance time in UTC; retained for recovery, never accepted as authorization.",
      ),
    deviceId: uuidSchema.describe("Registered Windows session device supplied by native code."),
    counterCode: z
      .string()
      .min(1)
      .max(32)
      .describe("Counter code from the signed financial-v1 grant and downloaded device series."),
    transaction: postedTransactionSchema.describe(
      "Exact issued document, including all original line, price, tax, stock, party and shipping snapshots. Upload must match live server preparation except createdAt.",
    ),
    business: businessProfileSchema.describe(
      "Business identity and display snapshot at issuance; server validates current semantic values.",
    ),
    invoiceSettings: invoiceSettingsSchema.describe(
      "Full issued invoice settings including logical version-0 defaults.",
    ),
    bankAccounts: z
      .array(bankAccountSchema)
      .max(12)
      .describe(
        "Exactly the unique referenced payment, bank display and QR accounts, ordered by ID; no unrelated bank or party-bank details.",
      ),
  })
  .strict();
export type FinancialIssue = z.infer<typeof financialIssueSchema>;
const allocationIds = z
  .array(
    uuidSchema.describe(
      "Client UUID for the corresponding allocation at the same array index. Reuse unchanged on retry.",
    ),
  )
  .max(500)
  .refine((ids) => new Set(ids).size === ids.length, "Allocation IDs must be unique");
export const financialCommandValidators = {
  "transaction.create": createTransactionSchema
    .innerType()
    .extend({ issued: financialIssueSchema })
    .strict(),
  "transaction.payment": createTransactionPaymentSchema
    .innerType()
    .extend({ issued: financialIssueSchema, allocationIds })
    .strict(),
  "transaction.return": createTransactionReturnSchema
    .innerType()
    .extend({ issued: financialIssueSchema })
    .strict(),
  "transaction.allocate": allocatePaymentSchema
    .innerType()
    .extend({ issued: financialIssueSchema, allocationIds })
    .strict(),
  "transaction.cancel": cancelTransactionSchema.extend({ issued: financialIssueSchema }).strict(),
  "invoice.revise": reviseInvoiceSchema.extend({ issued: financialIssueSchema }).strict(),
} as const;
export const financialSeriesSchema = z
  .object({
    id: uuidSchema,
    counterCode: z.string().min(1).max(32),
    financialVersion: z.literal(1),
    nextByYear: z.record(z.string().regex(/^\d{4}$/), z.number().int().safe().positive()),
  })
  .strict();
/** Metadata timestamps and revision counters are not printed business values. */
export function financialMetadataIdentity(value: unknown) {
  if (!value || typeof value !== "object") return canonicalJson(value);
  const {
    version: _v,
    updatedAt: _at,
    updatedByUserId: _by,
    ...fields
  } = value as Record<string, unknown>;
  return canonicalJson(fields);
}
export function financialTransactionIdentity(transaction: z.infer<typeof postedTransactionSchema>) {
  const { createdAt: _createdAt, ...value } = transaction;
  return canonicalJson(value);
}

export function financialCommandRequest(
  operation: (typeof financialCommandOperations)[number],
  input: unknown,
) {
  const {
    issued: _issued,
    allocationIds: _ids,
    ...value
  } = financialCommandValidators[operation].parse(input) as Record<string, unknown>;
  switch (operation) {
    case "transaction.create":
      return createTransactionSchema.parse(value);
    case "transaction.payment":
      return createTransactionPaymentSchema.parse(value);
    case "transaction.return":
      return createTransactionReturnSchema.parse(value);
    case "transaction.allocate":
      return allocatePaymentSchema.parse(value);
    case "transaction.cancel":
      return cancelTransactionSchema.parse(value);
    case "invoice.revise":
      return reviseInvoiceSchema.parse(value);
  }
}
