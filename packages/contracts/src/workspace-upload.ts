import { z } from "zod";
import {transactionResponseSchema,paymentAllocationResponseSchema} from "./transactions.ts";
import { uuidSchema } from "./primitives.ts";
import { localCommandSchema, localCommandValidators, type LocalCommand } from "./local-storage.ts";
import {
  partyResponseSchema,
  partyDefinitionResponseSchema,
  partyBankMutationResponseSchema,
} from "./parties.ts";
import { itemResponseSchema, itemCategoryResponseSchema } from "./items.ts";
import { godownResponseSchema, stockWriteResponseSchema } from "./inventory.ts";
import { itemBatchMutationResponseSchema } from "./item-batches.ts";
import { itemSettingsResponseSchema } from "./item-settings.ts";
import { itemPricingResponseSchema } from "./item-pricing.ts";
import { businessProfileResponseSchema } from "./businesses.ts";
import { quotationSchema } from "./quotations.ts";
import { cashBankEntryResponseSchema } from "./cash-bank.ts";
import { staffAttendanceEntrySchema, staffMemberSchema, staffSettingsResponseSchema } from "./staff.ts";

export const commandResponseValidators = {
  'transaction.create':transactionResponseSchema,'transaction.payment':transactionResponseSchema,'transaction.return':transactionResponseSchema,
  'transaction.cancel':transactionResponseSchema,'invoice.revise':transactionResponseSchema,'transaction.allocate':paymentAllocationResponseSchema,
  "party.create": partyResponseSchema,
  "party.patch": partyResponseSchema,
  "party.opening": partyResponseSchema,
  "party.archive": partyResponseSchema,
  "party.restore": partyResponseSchema,
  "party.bank": partyBankMutationResponseSchema,
  "party-category.create": partyDefinitionResponseSchema,
  "party-category.rename": partyDefinitionResponseSchema,
  "party-category.archive": partyDefinitionResponseSchema,
  "party-custom-field.create": partyDefinitionResponseSchema,
  "party-custom-field.rename": partyDefinitionResponseSchema,
  "party-custom-field.archive": partyDefinitionResponseSchema,
  "item.create": itemResponseSchema,
  "item.update": itemResponseSchema,
  "item.delete": z.null(),
  "item.restore": itemResponseSchema,
  "item-category.create": itemCategoryResponseSchema,
  "item-category.update": itemCategoryResponseSchema,
  "item-settings.patch": itemSettingsResponseSchema,
  "godown.create": godownResponseSchema,
  "godown.patch": godownResponseSchema,
  "stock.opening": stockWriteResponseSchema,
  "stock.adjust": stockWriteResponseSchema,
  "stock.transfer": stockWriteResponseSchema,
  "batch.mutate": itemBatchMutationResponseSchema,
  "serial.opening": stockWriteResponseSchema,
  "item-pricing.patch": itemPricingResponseSchema,
  "item-pricing.put-party": itemPricingResponseSchema,
  "item-pricing.delete-party": itemPricingResponseSchema,
  "business.patch": businessProfileResponseSchema,
  "staff.create": staffMemberSchema,
  "staff.update": staffMemberSchema,
  "staff.attendance": staffAttendanceEntrySchema,
  "staff.settings": staffSettingsResponseSchema,
  "quotation.create": quotationSchema,
  "quotation.update": quotationSchema,
  "quotation.cancel": quotationSchema,
  "quotation.convert": quotationSchema,
  "cash-bank.entry": cashBankEntryResponseSchema,
} satisfies Record<keyof typeof localCommandValidators, z.ZodTypeAny>;

export const uploadBatchSchema = z
  .object({ commands: z.array(localCommandSchema).min(1).max(25) })
  .strict()
  .refine(
    (value) =>
      new Set(value.commands.map((command) => command.mutationId)).size === value.commands.length,
    "Commands must have unique mutation IDs",
  );
export type UploadBatchInput = z.input<typeof uploadBatchSchema>;
export const commandReceiptSchema = z
  .object({
    command: localCommandSchema,
    userId: uuidSchema,
    businessId: uuidSchema,
    deviceId: uuidSchema,
    status: z.enum(["accepted", "conflict", "rejected"]),
    completedAt: z.string().datetime(),
    appliedSeq: z.number().int().safe().nonnegative().nullable(),
    response: z.unknown(),
    error: z
      .object({ code: z.string().min(1).max(120), message: z.string().max(1000) })
      .strict()
      .nullable(),
  })
  .strict()
  .superRefine((receipt, ctx) => {
    const accepted = receipt.status === "accepted";
    if (
      accepted
        ? receipt.appliedSeq === null ||
          receipt.error !== null ||
          !commandResponseValidators[receipt.command.operation].safeParse(receipt.response).success
        : receipt.appliedSeq !== null || receipt.response !== null || receipt.error === null
    ) {
      ctx.addIssue({ code: "custom", message: "Invalid command receipt" });
    }
  });
export type CommandReceipt = z.infer<typeof commandReceiptSchema>;
export const commandLookupSchema = z.object({ receipt: commandReceiptSchema.nullable() }).strict();
export const uploadBatchResponseSchema = z
  .object({
    results: z
      .array(
        z.union([
          commandReceiptSchema,
          z
            .object({
              mutationId: uuidSchema,
              status: z.literal("blocked"),
              error: z
                .object({ code: z.literal("dependency_pending"), message: z.string() })
                .strict(),
            })
            .strict(),
        ]),
      )
      .max(25),
  })
  .strict();
export type UploadBatchResponse = z.infer<typeof uploadBatchResponseSchema>;
export type CommandQueueEntry = { command: LocalCommand; attempts: number; nextAttemptAt: number };
