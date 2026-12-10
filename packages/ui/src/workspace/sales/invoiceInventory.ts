import type { QueryClient } from "@tanstack/react-query";
import type { CreateSalesInvoiceView } from "./CreateSalesInvoice.tsx";
import { inventoryQueryKeys } from "../inventory/InventoryIntegration.ts";
import { workspaceReadPolicy } from "../readPolicy.ts";
import type { createApiClient } from "@pos/api-client";
import type { LocalWorkspaceScope } from "@pos/contracts";
import { sumQuantities } from "@pos/domain";

type InvoiceInventory = Pick<
  Parameters<typeof CreateSalesInvoiceView>[0],
  "loadGodowns" | "loadItems"
>;
type InvoicePickerItem = Parameters<InvoiceInventory["loadGodowns"]>[1];
type Client = ReturnType<typeof createApiClient>;
export type SalesInvoiceInventorySource = Pick<
  Client["inventory"],
  "listBatches" | "listSerials" | "balances" | "listGodowns" | "searchItems"
> & { categories: Client["items"]["categories"] };
type BusinessScope = LocalWorkspaceScope;

export function createSalesInvoiceInventory(
  cache: QueryClient,
  scope: BusinessScope,
  source: SalesInvoiceInventorySource,
  kind: "sale" | "purchase" = "sale",
): InvoiceInventory {
  const keys = inventoryQueryKeys(scope.userId, scope.businessId);

  async function loadStock(itemId: string, item: InvoicePickerItem) {
    const mode = item?.tracking.mode;
    if (mode === "batch") {
      const data = await cache.fetchQuery({
        ...workspaceReadPolicy,
        queryKey: [...keys.prefix, "invoice-batches", itemId],
        queryFn: () => source.listBatches({ itemId, status: "active" }),
      });
      return { kind: "batch" as const, data };
    }
    if (mode === "serial") {
      const data = await cache.fetchQuery({
        ...workspaceReadPolicy,
        queryKey: [...keys.prefix, "invoice-serials", itemId],
        queryFn: () => source.listSerials({ itemId }),
      });
      return { kind: "serial" as const, data };
    }
    const data = await cache.fetchQuery({
      ...workspaceReadPolicy,
      queryKey: [...keys.prefix, "balances", itemId],
      queryFn: () => source.balances({ itemId }),
    });
    return { kind: "plain" as const, data };
  }

  return {
    async loadGodowns(itemId, item) {
      const availability = loadStock(itemId, item);
      const [locations, stock] = await Promise.all([
        cache.fetchQuery({
          ...workspaceReadPolicy,
          queryKey: keys.godowns,
          queryFn: () => source.listGodowns().then((result) => result.godowns),
        }),
        availability,
      ]);
      const active = locations.filter((location) => !location.archived);
      const activeById = new Map(active.map((location) => [location.id, location]));

      if (kind === "purchase" && stock.kind === "batch") {
        return stock.data.batches.flatMap(batch => active.map(location => ({
          id: batch.id + ":" + location.id,
          godownId: location.id,
          batchId: batch.id,
          batch: { batchId: batch.id, number: batch.number, expiresOn: batch.expiresOn, manufacturedOn: batch.manufacturedOn },
          name: batch.number + " · " + location.name + (batch.expiresOn ? " · Exp " + batch.expiresOn : ""),
          stock: batch.balances.find(balance => balance.godownId === location.id)?.qtyMilli ?? 0,
        })));
      }
      if (kind === "purchase" && stock.kind === "serial") {
        return stock.data.serials.filter(serial => serial.status !== "available").flatMap(serial =>
          active.map(location => ({
            id: serial.id + ":" + location.id,
            serialId: serial.id,
            godownId: location.id,
            name: serial.number + " · " + location.name,
            stock: 0,
          })),
        );
      }
      if (stock.kind === "batch") {
        return stock.data.batches.flatMap((batch) =>
          batch.balances.flatMap((balance) => {
            const location = activeById.get(balance.godownId);
            if (balance.qtyMilli <= 0 || !location) return [];
            return [
              {
                id: batch.id + ":" + balance.godownId,
                godownId: balance.godownId,
                batchId: batch.id,
                name:
                  batch.number +
                  " · " +
                  location.name +
                  (batch.expiresOn ? " · Exp " + batch.expiresOn : ""),
                stock: balance.qtyMilli,
              },
            ];
          }),
        );
      }
      if (stock.kind === "serial") {
        return stock.data.serials.flatMap((serial) => {
          const location = serial.godownId ? activeById.get(serial.godownId) : undefined;
          if (serial.status !== "available" || !location) return [];
          return [
            {
              id: serial.id,
              serialId: serial.id,
              godownId: location.id,
              name: serial.number + " · " + location.name,
              stock: 1000,
            },
          ];
        });
      }

      const balanceByGodown = new Map<string, number>();
      for (const balance of stock.data.balances) {
        if (!activeById.has(balance.godownId)) continue;
        const total = balanceByGodown.get(balance.godownId) ?? 0;
        balanceByGodown.set(balance.godownId, sumQuantities([total, balance.qtyMilli]));
      }
      return active.map(({ id, name }) => ({ id, name, stock: balanceByGodown.get(id) ?? 0 }));
    },
    async loadItems(query) {
      const [catalog, categories] = await Promise.all([
        source.searchItems(query),
        cache.fetchQuery({
          ...workspaceReadPolicy,
          queryKey: keys.categories,
          queryFn: () => source.categories().then((result) => result.categories),
        }),
      ]);
      return { items: catalog.items, totalCount: catalog.totalCount, categories };
    },
  };
}
