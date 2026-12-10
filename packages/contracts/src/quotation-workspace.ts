import { z } from "zod";
import { localWorkspaceScopeSchema } from "./local-storage.ts";

/** Local (offline) quotation operations: the same named methods as the Quotations API client. */
export const quotationWorkspaceOperationSchema = z.enum(["list", "get", "create", "update", "cancel", "convert"]);
export type QuotationWorkspaceOperation = z.infer<typeof quotationWorkspaceOperationSchema>;
export const quotationWorkspaceWrites = {
  create: "quotation.create",
  update: "quotation.update",
  cancel: "quotation.cancel",
  convert: "quotation.convert",
} as const satisfies Partial<Record<QuotationWorkspaceOperation, string>>;
export const quotationWorkspaceRequestSchema = z
  .object({ scope: localWorkspaceScopeSchema, operation: quotationWorkspaceOperationSchema, args: z.array(z.unknown()).max(2) })
  .strict();
export type QuotationWorkspaceRequest = z.infer<typeof quotationWorkspaceRequestSchema>;
