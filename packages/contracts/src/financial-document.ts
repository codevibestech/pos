import { z } from "zod";
import { uuidSchema } from "./primitives.ts";
import { localWorkspaceScopeSchema } from "./local-storage.ts";
import { transactionResponseSchema, invoiceHistoryResponseSchema } from "./transactions.ts";
import { financialIssueSchema } from "./offline-financial.ts";
import { localChangeSummarySchema } from "./workspace-conflicts.ts";
export const financialDocumentSchema = z
  .object({
    invoice: transactionResponseSchema,
    history: invoiceHistoryResponseSchema,
    payments: z.array(
      z
        .object({
          payment: transactionResponseSchema,
          allocatedPaise: z.number().int().safe().positive(),
        })
        .strict(),
    ),
    returns: z.array(transactionResponseSchema),
    issues: z.array(financialIssueSchema),
    issueStates: z.array(localChangeSummarySchema.extend({ issueId: uuidSchema })),
    changes: z.array(localChangeSummarySchema),
  })
  .strict();
export type FinancialDocument = z.infer<typeof financialDocumentSchema>;
export const financialOutputSchema = z
  .object({
    transaction: transactionResponseSchema.shape.transaction,
    issued: financialIssueSchema.nullable(),
    state: z.string().min(1).max(2000),
    cancelled: z.boolean(),
  })
  .strict();
export type FinancialOutput = z.infer<typeof financialOutputSchema>;
export const financialPrintRequestSchema = z
  .object({
    scope: localWorkspaceScopeSchema,
    transactionId: uuidSchema,
    issueId: uuidSchema.optional(),
    operation: z.enum(["pdf", "print"]),
  })
  .strict();
export type FinancialPrintRequest = z.infer<typeof financialPrintRequestSchema>;
