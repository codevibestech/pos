import type { QueryClient } from "@tanstack/react-query";
import { createSalesInvoiceInventory } from "@pos/ui";
import { readBusiness } from "../auth/session.ts";
export function createInvoiceInventory(
  cache: QueryClient,
  scope: Parameters<typeof readBusiness>[0],
  kind: 'sale' | 'purchase' = 'sale',
) {
  return createSalesInvoiceInventory(cache, scope, {
    listBatches: (input) => readBusiness(scope, (api) => api.inventory.listBatches(input)),
    listSerials: (input) => readBusiness(scope, (api) => api.inventory.listSerials(input)),
    balances: (input) => readBusiness(scope, (api) => api.inventory.balances(input)),
    listGodowns: () => readBusiness(scope, (api) => api.inventory.listGodowns()),
    searchItems: (input) => readBusiness(scope, (api) => api.inventory.searchItems(input)),
    categories: () => readBusiness(scope, (api) => api.items.categories()),
  }, kind);
}
