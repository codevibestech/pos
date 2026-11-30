import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { createInventoryWorkspaceRequest, type InventoryWorkspaceTransport } from "@pos/api-client";
import { godownUuidSchema } from "@pos/contracts";
import type { GodownStockRow, GodownTransferBatch } from "./GodownManagement.tsx";
import type {
  InventoryCatalog,
  InventoryIntegration,
  InventoryRead,
} from "./InventoryIntegration.ts";

function readState<T>(query: UseQueryResult<T>): InventoryRead<T> {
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
    invoiceSettingsHref,
  }: {
    userId: string;
    businessId: string;
    canWrite: boolean;
    showGodowns?: boolean;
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
  const prefix = ["inventory", userId, businessId] as const;
  const call = useMemo(
    () =>
      createInventoryWorkspaceRequest((operation, args) =>
        request({ userId, businessId }, operation, args),
      ),
    [request, userId, businessId],
  );
  const catalog = useQuery({
    queryKey: [...prefix, "catalog"],
    queryFn: () => call("listItems"),
    retry: false,
  });
  const categories = useQuery({
    queryKey: [...prefix, "categories"],
    queryFn: async () => (await call("listCategories")).categories,
    retry: false,
  });
  const godowns = useQuery({
    queryKey: [...prefix, "godowns"],
    queryFn: async () => (await call("listGodowns")).godowns,
    retry: false,
  });
  const balances = useQuery({
    queryKey: [...prefix, "balances", balanceItem],
    enabled: !!balanceItem,
    queryFn: () => call("balances", { itemId: balanceItem! }),
    retry: false,
  });
  const history = useQuery({
    queryKey: [...prefix, "history", itemId, offset],
    enabled: !!itemId,
    queryFn: () => call("history", { itemId: itemId!, offset }),
    retry: false,
  });
  const readItemActivity = useCallback(
    async (id: string) => (await call("history", { itemId: id, limit: 1 })).movements.length > 0,
    [call],
  );
  const write = async (operation: () => Promise<unknown>) => {
    if (!canWrite) throw new Error("Only the business owner can change inventory.");
    await operation();
    setOffset(0);
    void cache.invalidateQueries({ queryKey: prefix });
  };
  const categoryWrite = async <T extends { category: NonNullable<typeof categories.data>[number] }>(
    operation: () => Promise<T>,
  ) => {
    if (!canWrite) throw new Error("Only the business owner can change categories.");
    const { category } = await operation();
    cache.setQueryData<NonNullable<typeof categories.data>>([...prefix, "categories"], (rows) =>
      [...(rows ?? []).filter((row) => row.id !== category.id), category].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
    void cache.invalidateQueries({ queryKey: prefix });
    return category;
  };

  const integration: InventoryIntegration = {
    canWrite,
    catalog: readState(catalog),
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
        await write(() => call("createItem", input, batch, opening));
      } catch (error) {
        // A multi-step item save may have committed some changes before failing.
        void cache.invalidateQueries({ queryKey: prefix });
        throw error;
      }
    },
    updateItem: (id, input) => write(() => call("updateItem", id, input)),
    removeItem: (id) =>
      write(() => {
        const item = catalog.data?.items.find((item) => item.id === id);
        if (!item) throw new Error("Reload inventory before deleting this item.");
        return call("removeItem", id, { baseVersion: item.version });
      }),
    createGodown: (input) => write(() => call("createGodown", input)),
    patchGodown: (id, input) => write(() => call("patchGodown", id, input)),
    openingStock: (input) => write(() => call("openingStock", input)),
    adjustStock: (input) => write(() => call("adjustStock", input)),
    transfer: (input) => write(() => call("transfer", input)),
  };
  const loadStock = async (
    godownId: string,
    items: InventoryCatalog["items"],
  ): Promise<GodownStockRow[]> => {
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
    await call("transferBatch", input);
  };
  return { inventory: integration, loadStock, transferBatch, scope: userId + ":" + businessId };
}
