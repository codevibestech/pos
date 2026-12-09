import { createFinancialWorkspaceClient, createInventoryWorkspaceRequest } from "@pos/api-client";
import { createSalesInvoiceInventory } from "@pos/ui";
import type { LocalWorkspaceScope } from "@pos/contracts";
import type { QueryClient } from "@tanstack/react-query";
import { desktopAuth } from "./auth";
export const desktopFinancial = (scope: LocalWorkspaceScope) =>
  createFinancialWorkspaceClient((operation, args) =>
    desktopAuth.financialRequest({ scope, operation, args }),
  );
export function desktopInvoiceInventory(cache: QueryClient, scope: LocalWorkspaceScope) {
  const request = createInventoryWorkspaceRequest((operation, args) =>
    desktopAuth.inventoryRequest(scope, operation, args),
  );
  return createSalesInvoiceInventory(cache, scope, {
    listBatches: (input) => request("listBatches", input),
    listSerials: (input) => request("listSerials", input),
    balances: (input) => request("balances", input),
    listGodowns: () => request("listGodowns"),
    searchItems: (input) => request("searchItems", input),
    categories: () => request("listCategories"),
  });
}
