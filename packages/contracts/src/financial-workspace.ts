import { z } from "zod";
import { localWorkspaceScopeSchema } from "./local-storage.ts";

/** Read-only native operations over a completely bootstrapped local workspace. */
export const financialWorkspaceOperationSchema = z.enum([
  "transactions",
  "transaction",
  "ledger",
  "outstanding",
  "ageing",
]);
export const financialWorkspaceRequestSchema = z
  .object({
    scope: localWorkspaceScopeSchema,
    operation: financialWorkspaceOperationSchema,
    args: z.array(z.unknown()).max(2),
  })
  .strict();
export type FinancialWorkspaceOperation = z.infer<typeof financialWorkspaceOperationSchema>;
export type FinancialWorkspaceRequest = z.infer<typeof financialWorkspaceRequestSchema>;
