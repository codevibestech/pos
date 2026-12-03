import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { createInventoryWorkspaceRequest, type InventoryWorkspaceTransport } from "@pos/api-client";
import { godownUuidSchema } from "@pos/contracts";
import type { GodownStockRow, GodownTransferBatch } from "./GodownManagement.tsx";
import {
  inventoryQueryKeys,
  type InventoryCatalog,
  type InventoryIntegration,
  type InventoryRead,
} from "./InventoryIntegration.ts";
import { workspaceReadPolicy } from "../readPolicy.ts";
import { inventoryInvalidationKeys, type InventoryChange } from "./invalidation.ts";

function readState<T>(query: UseQueryResult<T, unknown>): InventoryRead<T> {
  return {
    data: query.data,
    pending: !query.data && query.isFetching,
    refreshing: !!query.data && query.isFetching,
    error: (query.isError && !query.isFetching) || query.isPaused,
    retry: () => {
      void query.refetch();
    },
  };
}

export function useInventoryIntegration(
  {
    userId,
    businessId,
    canWrite,
    showGodowns = false,
    pagedCatalogue = false,
    enableItemManagement = false,
    invoiceSettingsHref,
  }: {
    userId: string;
    businessId: string;
    canWrite: boolean;
    showGodowns?: boolean;
    pagedCatalogue?: boolean;
    enableItemManagement?: boolean;
    invoiceSettingsHref?: string | undefined;
  },
  request: InventoryWorkspaceTransport,
) {
  const cache = useQueryClient();
  const [params, setParams] = useSearchParams();
  const itemParam = godownUuidSchema.safeParse(params.get("item"));
  const itemId = !showGodowns && itemParam.success ? itemParam.data : undefined;
  const [offset, setOffset] = useState(0);
  const [balanceOverride, setBalanceOverride] = useState<string>();
  const balanceItem = balanceOverride ?? itemId;
  const keys = inventoryQueryKeys(userId, businessId);
  const prefix = keys.prefix;
  const call = useMemo(
    () =>
      createInventoryWorkspaceRequest((operation, args) =>
        request({ userId, businessId }, operation, args),
      ),
    [request, userId, businessId],
  );
  const catalog = useQuery({
    ...workspaceReadPolicy,
    queryKey: keys.catalog,
    enabled: !pagedCatalogue,
    queryFn: () => call("listItems"),
    retry: false,
  });
  const selectedItem = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...keys.catalog, "detail", itemId],
    enabled: pagedCatalogue && !!itemId,
    queryFn: async () =>
      (await call("searchItems", { itemId: itemId!, perPage: 1 })).items[0] ?? null,
  });
  const categories = useQuery({
    ...workspaceReadPolicy,
    queryKey: keys.categories,
    enabled: !showGodowns,
    queryFn: async () => (await call("listCategories")).categories,
    retry: false,
  });
  const godowns = useQuery({
    ...workspaceReadPolicy,
    queryKey: keys.godowns,
    queryFn: async () => (await call("listGodowns")).godowns,
    retry: false,
  });
  const balances = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...prefix, "balances", balanceItem],
    enabled: !!balanceItem,
    queryFn: () => call("balances", { itemId: balanceItem! }),
    retry: false,
  });
  const history = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...prefix, "history", itemId, offset],
    enabled: !!itemId,
    queryFn: () => call("history", { itemId: itemId!, offset }),
    retry: false,
  });
  const readItemActivity = useCallback(
    async (id: string) => {
      const activity = await cache.fetchQuery({
          queryKey: ["inventory", userId, businessId, "activity", id],
          staleTime: 0,
          gcTime: 0,
          retry: false,
          queryFn: () => call("itemActivity", id),
        });
      return activity.hasStockActivity || activity.hasInvoiceActivity;
    },
    [call, cache, userId, businessId],
  );
  const invalidate = (change: InventoryChange) =>
    Promise.all(
      inventoryInvalidationKeys(userId, businessId, change).map((queryKey) =>
        cache.invalidateQueries({ queryKey }),
      ),
    );
  const write = async (operation: () => Promise<unknown>, change: InventoryChange) => {
    if (!canWrite) throw new Error("Only the business owner can change inventory.");
    await operation();
    setOffset(0);
    void invalidate(change);
  };
  const categoryWrite = async <T extends { category: NonNullable<typeof categories.data>[number] }>(
    operation: () => Promise<T>,
  ) => {
    if (!canWrite) throw new Error("Only the business owner can change categories.");
    const { category } = await operation();
    cache.setQueryData<NonNullable<typeof categories.data>>(
      keys.categories,
      (rows) =>
        rows &&
        [...rows.filter((row) => row.id !== category.id), category].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
    );
    if (!cache.getQueryData(keys.categories))
      void cache.invalidateQueries({ queryKey: keys.categories });
    void cache.invalidateQueries({ queryKey: ["invoice-items", userId + ":" + businessId] });
    if (pagedCatalogue && category.version > 1)
      void cache.invalidateQueries({ queryKey: keys.catalog });
    // The response contains the complete category. Catalogue items reference its
    // stable ID; neither stock nor item records changed, so no follow-up reads.
    return category;
  };
  const godownWrite = async (
    operation: () => Promise<{ godown: NonNullable<typeof godowns.data>[number] }>,
  ) => {
    if (!canWrite) throw new Error("Only the business owner can change godowns.");
    const { godown } = await operation();
    cache.setQueryData<NonNullable<typeof godowns.data>>(
      keys.godowns,
      (rows) =>
        rows &&
        (rows.some((row) => row.id === godown.id)
          ? rows.map((row) => (row.id === godown.id ? godown : row))
          : [...rows, godown]),
    );
    if (!cache.getQueryData(keys.godowns)) void cache.invalidateQueries({ queryKey: keys.godowns });
    void cache.invalidateQueries({ queryKey: ["invoice-godowns", userId + ":" + businessId] });
  };

  const pricingWrite = async (id: string, operation: () => ReturnType<typeof integrationPricing>) => {
    if (!canWrite) throw new Error("Only the business owner can change item pricing.");
    try {
      const result = await operation();
      cache.setQueryData([...keys.catalog, "pricing", id], result);
    } catch (error) {
      if (error && typeof error === "object" && "status" in error && error.status === 409)
        void cache.invalidateQueries({ queryKey: [...keys.catalog, "pricing", id] });
      throw error;
    }
  };
  function integrationPricing(id: string) { return call("itemPricing", id); }
  const listBatches: NonNullable<InventoryIntegration["itemManagement"]>["listBatches"] = query => call("listBatches", query);
  const mutateBatch: NonNullable<InventoryIntegration["itemManagement"]>["mutateBatch"] = async input => {
    if (!canWrite) throw new Error("Only the business owner can change batches.");
    const queryKey = [...keys.catalog, "batches", input.itemId];
    try {
      const { batch, itemVersion } = await call("mutateBatch", input);
      cache.setQueryData<Awaited<ReturnType<typeof listBatches>>>(queryKey, previous => {
        if (!previous) return undefined;
        const batches = previous.batches.some(row => row.id === batch.id)
          ? previous.batches.map(row => row.id === batch.id ? batch : row)
          : [...previous.batches, batch];
        return { ...previous, itemVersion, batches };
      });
      setOffset(0);
      void invalidate("stock");
    } catch (error) {
      if (error && typeof error === "object" && "status" in error && error.status === 409)
        void cache.invalidateQueries({ queryKey });
      throw error;
    }
  };

  const integration: InventoryIntegration = {
    canWrite,
    ...(enableItemManagement && { itemManagement: {
      scope: userId + ":" + businessId,
      catalogKey: keys.catalog,
      listBatches,
      listSerials: (query) => call("listSerials", query),
      mutateBatch,
      postSerialOpening: (input) => write(() => call("postSerialOpening", input), "stock"),
      pricing: integrationPricing,
      patchPricing: (id, input) => pricingWrite(id, () => call("patchItemPricing", id, input)),
      putPartyPrice: (id, partyId, input) => pricingWrite(id, () => call("putItemPartyPrice", id, partyId, input)),
      deletePartyPrice: (id, partyId, input) => pricingWrite(id, () => call("deleteItemPartyPrice", id, partyId, input)),
      listParties: (query = {}) => call("listPricingParties", query),
      party: (id) => call("pricingParty", id),
    } }),
    catalog: readState(catalog),
    ...(pagedCatalogue && {
      pagedCatalog: { key: keys.catalog, load: (query) => call("searchItems", query) },
      selectedItem: readState(selectedItem),
    }),
    categories: readState(categories),
    godowns: readState(godowns),
    balances: readState(balances),
    history: readState(history),
    itemSettings: {
      scope: userId + ":" + businessId,
      ...(invoiceSettingsHref && { invoiceSettingsHref }),
      load: () => call("itemSettings").then((result) => result.itemSettings),
      save: async (input) => {
        if (!canWrite) throw new Error("Only the business owner can change item settings.");
        return (await call("saveItemSettings", input)).itemSettings;
      },
    },
    readItemActivity,
    createCategory: (input) => categoryWrite(() => call("createCategory", input)),
    updateCategory: (id, input) => categoryWrite(() => call("updateCategory", id, input)),
    itemId,
    offset,
    setOffset,
    selectBalanceItem: setBalanceOverride,
    selectItem: (id) => {
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (id) next.set("item", id);
        else next.delete("item");
        return next;
      });
      setOffset(0);
    },
    createItem: async (input, batch, opening) => {
      try {
        await write(() => call("createItem", input, batch, opening), "stock");
      } catch (error) {
        // A multi-step item save may have committed some changes before failing.
        void invalidate("stock");
        throw error;
      }
    },
    updateItem: (id, input) => write(() => call("updateItem", id, input), "items"),
    convertToBatch: (input) => write(() => call("convertToBatch", input), "stock"),
    restoreItem: (id, input) => write(() => call("restoreItem", id, input), "items"),
    removeItem: (id, baseVersion) =>
      write(() => {
        const version = baseVersion ?? catalog.data?.items.find((item) => item.id === id)?.version;
        if (version === undefined) throw new Error("Reload inventory before deleting this item.");
        return call("removeItem", id, { baseVersion: version });
      }, "items"),
    createGodown: (input) => godownWrite(() => call("createGodown", input)),
    patchGodown: (id, input) => godownWrite(() => call("patchGodown", id, input)),
    openingStock: (input) => write(() => call("openingStock", input), "stock"),
    adjustStock: (input) => write(() => call("adjustStock", input), "stock"),
    transfer: (input) => write(() => call("transfer", input), "stock"),
  };
  const loadStock = async (
    godownId: string,
    items: InventoryCatalog["items"],
  ): Promise<GodownStockRow[]> => {
    if (!items.length) return [];
    const byId = new Map(items.map((item) => [item.id, item]));
    const rows = await call(
      "loadGodownStock",
      godownId,
      items.map((item) => ({ id: item.id, trackingMode: item.tracking.mode })),
    );
    return rows.flatMap(({ itemId, ...row }) => {
      const item = byId.get(itemId);
      return item ? [{ item, ...row }] : [];
    });
  };
  const transferBatch: GodownTransferBatch = async (input) => {
    if (!canWrite) throw new Error("Only the business owner can transfer stock.");
    await write(() => call("transferBatch", input), "stock");
  };
  return { inventory: integration, loadStock, transferBatch, scope: userId + ":" + businessId };
}
