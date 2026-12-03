import {
  createItemSchema,
  type AccountContext,
  type CreateItemRequest,
  type ItemBatchMutation,
  type OpeningStockRequest,
} from "@pos/contracts";
import { ApiError, type createApiClient } from "./index.ts";
import { createBusinessReadBatch } from "./business-read-batch.ts";

type Api = ReturnType<typeof createApiClient>;
type CatalogItem = Awaited<ReturnType<Api["inventory"]["listItems"]>>["items"][number];
type StockItem = { id: string; trackingMode: CatalogItem["tracking"]["mode"] };
type StockRow = { itemId: string; batch: string | null; batchId?: string; quantity: number };
type BatchSave = Extract<ItemBatchMutation, { action: "save" }>;
type BatchTransfer = Extract<ItemBatchMutation, { action: "transfer" }>;

export class InventoryItemSetupError extends Error {
  readonly status: number | undefined;
  constructor(message: string, cause?: unknown, status?: number) {
    super(message, { cause });
    this.status = status;
  }
}

async function createItem(
  api: Api,
  input: CreateItemRequest,
  batch?: BatchSave,
  opening?: readonly OpeningStockRequest[],
) {
  if (
    (batch && (batch.action !== "save" || batch.itemId !== input.id)) ||
    opening?.some((entry) => entry.itemId !== input.id)
  ) {
    throw new ApiError(
      400,
      "invalid_item_setup",
      "Batch and opening stock must belong to the item being created.",
    );
  }
  // This is a recoverable multi-request setup, not one server transaction.
  // Compare stored catalogue values without retry-only request metadata.
  const { items } = await api.inventory.searchItems({ itemId: input.id, perPage: 1 });
  const existing = items.find((item) => item.id === input.id);
  if (!existing) await api.items.create(input);
  else {
    const expected = createItemSchema
      .omit({ mutationId: true })
      .parse({ ...input, lowStockAtMilli: input.lowStockAtMilli ?? null });
    const expectedSaleBasis = expected.salePriceIncludesTax ?? expected.priceIsInclusive;
    const expectedPurchaseBasis = expected.purchasePriceIncludesTax ?? expected.priceIsInclusive;
    expected.priceIsInclusive = expectedSaleBasis;
    expected.salePriceIncludesTax = expectedSaleBasis;
    expected.purchasePriceIncludesTax = expectedPurchaseBasis;
    expected.mrpPaise ??= null;
    const stored = createItemSchema.omit({ mutationId: true }).parse({
      ...existing,
      hsn: existing.hsn ?? undefined,
      priceIsInclusive: Boolean(existing.priceIsInclusive),
      salePriceIncludesTax: existing.salePriceIncludesTax ?? Boolean(existing.priceIsInclusive),
      purchasePriceIncludesTax: existing.purchasePriceIncludesTax ?? Boolean(existing.priceIsInclusive),
      mrpPaise: existing.mrpPaise ?? null,
      tracking:
        batch && existing.tracking.mode === "batch"
          ? { mode: "batch", batches: [] }
          : existing.tracking,
    });
    if (JSON.stringify(stored) !== JSON.stringify(createItemSchema.omit({ mutationId: true }).parse(expected))) {
      throw new InventoryItemSetupError(
        "An item with this ID already exists with different details. Refresh inventory.",
      );
    }
  }
  if (batch) {
    try {
      await api.inventory.mutateBatch(batch);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) throw error;
      const rejected = error instanceof ApiError && error.status < 500;
      const message = rejected
        ? "Item was created. Batch save failed: " + error.message
        : "Item was created, but the batch save could not be confirmed. Retry with the same values.";
      throw new InventoryItemSetupError(message, error, rejected ? error.status : undefined);
    }
  }
  if (opening?.length) {
    try {
      for (const entry of opening) await api.inventory.openingStock(entry);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) throw error;
      throw new InventoryItemSetupError(
        "Item was created. Opening stock is incomplete or unconfirmed. Retry with the same values to avoid posting it twice.",
        error,
      );
    }
  }
}

async function loadGodownStock(api: Api, godownId: string, items: readonly StockItem[]) {
  const rows: StockRow[] = [];
  for (let offset = 0; offset < items.length; offset += 6) {
    const batch = await Promise.allSettled(
      items.slice(offset, offset + 6).map(async ({ id, trackingMode }): Promise<StockRow[]> => {
        if (trackingMode === "batch") {
          const { batches } = await api.inventory.listBatches({ itemId: id });
          return batches.flatMap((entry) => {
            const quantity = entry.balances.find((row) => row.godownId === godownId)?.qtyMilli;
            return quantity
              ? [{ itemId: id, batch: entry.number, batchId: entry.id, quantity }]
              : [];
          });
        }
        const stock = await api.inventory.balances({ itemId: id, godownId });
        const quantity = stock.balances.find((row) => row.godownId === godownId)?.qtyMilli;
        return quantity ? [{ itemId: id, batch: null, quantity }] : [];
      }),
    );
    // Wait for every read before letting the session switch to another business.
    for (const result of batch) {
      if (result.status === "rejected") throw result.reason;
      rows.push(...result.value);
    }
  }
  return rows;
}

function readOperations(api: Api) {
  return {
    listItems: api.inventory.listItems,
    searchItems: api.inventory.searchItems,
    listCategories: api.items.categories,
    listGodowns: api.inventory.listGodowns,
    balances: api.inventory.balances,
    history: api.inventory.history,
    itemActivity: api.items.activity,
    itemSettings: api.itemSettings.current,
    listBatches: api.inventory.listBatches,
    listSerials: api.inventory.listSerials,
    itemPricing: api.items.pricing,
    listPricingParties: api.parties.list,
    pricingParty: api.parties.get,
    loadGodownStock: (godownId: string, items: readonly StockItem[]) =>
      loadGodownStock(api, godownId, items),
  };
}

function writeOperations(api: Api) {
  return {
    createItem: (
      input: CreateItemRequest,
      batch?: BatchSave,
      opening?: readonly OpeningStockRequest[],
    ) => createItem(api, input, batch, opening),
    updateItem: api.items.update,
    removeItem: api.items.remove,
    restoreItem: api.items.restore,
    createCategory: api.items.createCategory,
    updateCategory: api.items.updateCategory,
    saveItemSettings: api.itemSettings.patch,
    createGodown: api.inventory.createGodown,
    patchGodown: api.inventory.patchGodown,
    openingStock: api.inventory.openingStock,
    adjustStock: api.inventory.adjustStock,
    transfer: api.inventory.transfer,
    mutateBatch: api.inventory.mutateBatch,
    postSerialOpening: api.inventory.postSerialOpening,
    patchItemPricing: api.items.patchPricing,
    putItemPartyPrice: api.items.putPartyPrice,
    deleteItemPartyPrice: api.items.deletePartyPrice,
    convertToBatch: (input: Extract<ItemBatchMutation, { action: "convert" }>) => {
      if (input?.action !== "convert")
        throw new ApiError(400, "invalid_batch_conversion", "Choose a batch conversion.");
      return api.inventory.mutateBatch(input);
    },
    transferBatch: async (input: BatchTransfer) => {
      if (input?.action !== "transfer")
        throw new ApiError(400, "invalid_batch_transfer", "Choose a batch transfer.");
      return api.inventory.mutateBatch(input);
    },
  };
}

type Reads = ReturnType<typeof readOperations>;
type Writes = ReturnType<typeof writeOperations>;
type InventoryWorkspaceApi = Reads & Writes;
export type InventoryWorkspaceOperation = keyof InventoryWorkspaceApi;
export type InventoryWorkspaceRequest = <K extends InventoryWorkspaceOperation>(
  operation: K,
  ...args: Parameters<InventoryWorkspaceApi[K]>
) => Promise<Awaited<ReturnType<InventoryWorkspaceApi[K]>>>;
type InventoryWorkspaceScope = {
  userId: AccountContext["userId"];
  businessId: NonNullable<AccountContext["businessId"]>;
};
export type InventoryWorkspaceTransport = (
  scope: InventoryWorkspaceScope,
  operation: InventoryWorkspaceOperation,
  args: unknown[],
) => Promise<unknown>;

/** Group same-turn reads under one live identity check, never cache identity.
 * The supplied runner must hold its session lock until the callback settles.
 */
export function createBatchedInventoryTransport(
  run: <T>(
    scope: InventoryWorkspaceScope,
    work: (api: Api, identity: AccountContext) => Promise<T>,
  ) => Promise<T>,
): InventoryWorkspaceTransport {
  const batch = createBusinessReadBatch(run);
  // Explicit read-only allowlist. Mutations keep their own live check and lock.
  const reads = new Set<InventoryWorkspaceOperation>([
    "listItems",
    "searchItems",
    "listCategories",
    "listGodowns",
    "balances",
    "history",
    "itemActivity",
    "itemSettings",
    "listBatches",
    "listSerials",
    "itemPricing",
    "listPricingParties",
    "pricingParty",
    "loadGodownStock",
  ]);
  return (scope, operation, args) => {
    if (!reads.has(operation)) {
      // Preserve invocation order: queued reads acquire the lock before this write.
      batch.flush();
      return run(scope, (api, identity) =>
        runInventoryWorkspaceOperation(api, identity.role === "owner", operation, args),
      );
    }
    return batch.read(scope, (api, identity) =>
      runInventoryWorkspaceOperation(api, identity.role === "owner", operation, args),
    );
  };
}

export function createInventoryWorkspaceRequest(
  request: (operation: InventoryWorkspaceOperation, args: unknown[]) => Promise<unknown>,
): InventoryWorkspaceRequest {
  return ((operation, ...args) => request(operation, args)) as InventoryWorkspaceRequest;
}

export async function runInventoryWorkspaceOperation(
  api: Api,
  canWrite: boolean,
  operation: unknown,
  args: unknown,
): Promise<unknown> {
  if (typeof operation !== "string" || !Array.isArray(args)) {
    throw new ApiError(
      400,
      "invalid_inventory_operation",
      "This inventory operation is unavailable.",
    );
  }
  const reads = readOperations(api);
  if (Object.hasOwn(reads, operation))
    return Reflect.apply(reads[operation as keyof Reads], undefined, args);
  const writes = writeOperations(api);
  if (!Object.hasOwn(writes, operation))
    throw new ApiError(
      400,
      "invalid_inventory_operation",
      "This inventory operation is unavailable.",
    );
  if (!canWrite)
    throw new ApiError(403, "forbidden", "Only the business owner can change inventory.");
  return Reflect.apply(writes[operation as keyof Writes], undefined, args);
}
