import { z } from "zod";
import { localWorkspaceScopeSchema } from "./local-storage.ts";

/** Local (offline) Cash & Bank operations: the same named methods as the Cash & Bank API client. */
export const cashBankWorkspaceOperationSchema = z.enum(["summary", "statement", "createEntry"]);
export type CashBankWorkspaceOperation = z.infer<typeof cashBankWorkspaceOperationSchema>;
export const cashBankWorkspaceRequestSchema = z
  .object({ scope: localWorkspaceScopeSchema, operation: cashBankWorkspaceOperationSchema, args: z.array(z.unknown()).max(1) })
  .strict();
export type CashBankWorkspaceRequest = z.infer<typeof cashBankWorkspaceRequestSchema>;
