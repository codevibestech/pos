import * as C from "@pos/contracts";
import type { createApiClient } from "./index.ts";

type CashBankClient = ReturnType<typeof createApiClient>["cashBank"];
/** The Cash & Bank API client's methods over a local workspace transport (desktop IPC), validated like HTTP responses. */
export function createCashBankWorkspaceClient(
  request: (operation: C.CashBankWorkspaceOperation, args: unknown[]) => Promise<unknown>,
): CashBankClient {
  return {
    summary: async () => C.cashBankSummarySchema.parse(await request("summary", [])),
    statement: async (input) => C.cashBankStatementSchema.parse(await request("statement", [C.cashBankStatementQuerySchema.parse(input)])),
    createEntry: async (input) => C.cashBankEntryResponseSchema.parse(await request("createEntry", [C.createCashBankEntrySchema.parse(input)])),
  };
}
