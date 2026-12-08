import type { FinancialWorkspaceOperation } from "@pos/contracts";
import type { createApiClient } from "./index.ts";

type Client = ReturnType<typeof createApiClient>;
export type FinancialWorkspaceApi = {
  transactions: Client["transactions"]["list"];
  transaction: Client["transactions"]["get"];
  ledger: Client["parties"]["ledger"];
  outstanding: Client["reports"]["outstanding"];
  ageing: Client["reports"]["ageing"];
};
export function createFinancialWorkspaceClient(
  request: (operation: FinancialWorkspaceOperation, args: unknown[]) => Promise<unknown>,
): FinancialWorkspaceApi {
  return {
    transactions: (...args) => request("transactions", args),
    transaction: (...args) => request("transaction", args),
    ledger: (...args) => request("ledger", args),
    outstanding: (...args) => request("outstanding", args),
    ageing: (...args) => request("ageing", args),
  } as FinancialWorkspaceApi;
}
