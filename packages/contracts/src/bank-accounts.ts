import { z } from "zod";
import { MAX_PROFILE_VERSION } from "./businesses.ts";
import { uuidSchema } from "./primitives.ts";
const bankUuid = uuidSchema.toLowerCase();

const text = z.string().trim().min(1).max(200);
export const payeeNameSchema = text;
export const bankAccountNumberSchema = z.string().trim().regex(/^[0-9]{1,18}$/, "Use 1–18 account-number digits");
// RBI IFSC layout only. This does not verify a bank, branch or account owner.
export const ifscSchema = z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Use an 11-character IFSC");
// Conservative POS syntax policy, not PSP validation or proof of ownership.
export const upiIdSchema = z.string().trim().min(3).max(255)
  .regex(/^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+$/, "Use a UPI ID such as name@bank");
export const bankDetailsSchema = z.object({
  accountNumber: bankAccountNumberSchema, accountHolderName: text, ifsc: ifscSchema, bankName: text, branchName: text,
}).strict();
export const bankDetailsFormSchema = bankDetailsSchema.extend({ confirmAccountNumber: bankAccountNumberSchema }).strict()
  .refine(v => v.accountNumber === v.confirmAccountNumber, { message: "Account numbers must match", path: ["confirmAccountNumber"] });
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value + "T00:00:00Z");
  return value.slice(0, 4) !== "0000" && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Use a valid calendar date");
export const bankOpeningInputSchema = z.object({
  id: bankUuid, amountPaise: z.number().int().safe(), asOfDate: dateOnly,
}).strict();
export const bankOpeningEntrySchema = bankOpeningInputSchema.extend({
  businessId: uuidSchema, bankAccountId: uuidSchema,
  createdAt: z.string().datetime({ offset: true }), createdByUserId: uuidSchema,
}).strict();
export const bankAccountValuesSchema = z.object({
  name: z.string().trim().min(1).max(40), details: bankDetailsSchema.nullable(), upiId: upiIdSchema.nullable(),
}).strict();
export const bankAccountChangesSchema = bankAccountValuesSchema.partial().strict()
  .refine(v => Object.values(v).some(value => value !== undefined), "Supply at least one account field");
export const createBankAccountSchema = bankAccountValuesSchema.extend({
  id: bankUuid, mutationId: bankUuid, openingEntry: bankOpeningInputSchema.optional(),
}).strict();
export const patchBankAccountSchema = z.object({
  mutationId: bankUuid, baseVersion: z.number().int().positive().max(MAX_PROFILE_VERSION - 1), changes: bankAccountChangesSchema,
}).strict();
export const archiveBankAccountSchema = z.object({
  mutationId: bankUuid, baseVersion: z.number().int().positive().max(MAX_PROFILE_VERSION - 1),
}).strict();
export const bankAccountIdParamsSchema = z.object({ id: uuidSchema }).strict();
export const bankAccountsQuerySchema = z.object({ includeArchived: z.enum(["true", "false"]).optional() }).strict();
export const bankAccountSchema = bankAccountValuesSchema.extend({
  id: uuidSchema, businessId: uuidSchema, version: z.number().int().positive().max(MAX_PROFILE_VERSION),
  createdAt: z.string().datetime({ offset: true }), updatedAt: z.string().datetime({ offset: true }), updatedByUserId: uuidSchema,
  archivedAt: z.string().datetime({ offset: true }).nullable(), openingEntry: bankOpeningEntrySchema.nullable(),
}).strict();
export const bankAccountResponseSchema = z.object({ bankAccount: bankAccountSchema }).strict();
export const bankAccountsResponseSchema = z.object({ bankAccounts: z.array(bankAccountSchema) }).strict();
export const upiPaymentQrInputSchema = z.object({ upiId: upiIdSchema, payeeName: payeeNameSchema }).strict();
export type UpiPaymentQrInput = z.infer<typeof upiPaymentQrInputSchema>;
export const paymentQrSchema = upiPaymentQrInputSchema.extend({
  bankAccountId: uuidSchema, accountVersion: z.number().int().positive(),
  upiUri: z.string().startsWith("upi://pay?"), svg: z.string().startsWith("<svg").max(1_000_000),
  verification: z.literal("unverified"),
}).strict();
export const paymentQrResponseSchema = z.object({ paymentQr: paymentQrSchema }).strict();
export type BankAccountValues = z.infer<typeof bankAccountValuesSchema>;
export type BankAccount = z.infer<typeof bankAccountSchema>;
export type BankOpeningEntry = z.infer<typeof bankOpeningEntrySchema>;
export type CreateBankAccountInput = z.infer<typeof createBankAccountSchema>;
export type PatchBankAccountInput = z.infer<typeof patchBankAccountSchema>;
export type ArchiveBankAccountInput = z.infer<typeof archiveBankAccountSchema>;
export type BankAccountsQuery = z.infer<typeof bankAccountsQuerySchema>;

/** Selections are separate: an account may provide UPI without printed bank details. */
export function bankAccountSelectionIssue(account: Pick<BankAccount, "archivedAt" | "details" | "upiId">, selection: "bank" | "qr"): string | null {
  if (account.archivedAt !== null) return "Account is archived";
  if (selection === "bank" && account.details === null) return "Bank details are required for invoice display";
  if (selection === "qr" && account.upiId === null) return "A UPI ID is required for a payment QR";
  return null;
}
