import * as C from "@pos/contracts";
import { sumPaise } from "@pos/domain";
import {
  LocalWorkspaceModel,
  localCompare,
  localPage,
  localConflict,
} from "./workspace-local-model.ts";

export function readLocalParties(
  model: LocalWorkspaceModel,
  operation: string,
  args: unknown[],
): unknown {
  const [input = {}, extra = {}] = args;
  const parties = model.all("party", C.partySchema);
  if (operation === "get") return { party: model.party(C.uuidSchema.parse(input)) };
  if (operation === "balance") {
    const id = C.uuidSchema.parse(input);
    model.party(id);
    const query = C.partyBalanceQuerySchema.parse(extra);
    const asOfDate = query.asOfDate ?? model.today();
    const balancePaise = model.balance(id, asOfDate);
    return {
      partyId: id,
      asOfDate,
      balancePaise,
      receivablePaise: Math.max(0, balancePaise),
      payablePaise: Math.max(0, -balancePaise),
    };
  }
  if (operation === "bankDetails") {
    const id = C.uuidSchema.parse(input);
    const party = model.party(id);
    const bank = model.records.get(`party-bank:${id}`);
    if (!bank)
      localConflict("Private bank data is not hydrated. Reconnect before opening these details.");
    const result = C.partyBankDetailsResponseSchema.parse(bank.value);
    return { ...result, version: party.version };
  }
  if (operation === "summary") {
    const asOfDate = C.partySummaryQuerySchema.parse(input).asOfDate ?? model.today();
    const active = parties.filter((row) => !row.archivedAt);
    const balances = active.map((row) => model.balance(row.id, asOfDate));
    return C.partySummaryResponseSchema.parse({
      scope: "active-parties",
      asOfDate,
      totalParties: active.length,
      toCollectPaise: sumPaise(balances.filter((value) => value > 0)),
      toPayPaise: sumPaise(balances.filter((value) => value < 0).map((value) => -value)),
      ...model.overdue(asOfDate),
    });
  }
  if (operation === "list") {
    const query = C.partiesQuerySchema.parse(input);
    const date = query.asOfDate ?? model.today();
    const balance = (id: string) => model.balance(id, date);
    const rows = parties.filter(
      (row) =>
        (query.includeArchived === "true" || !row.archivedAt) &&
        (!query.type || row.type === query.type) &&
        (!query.categoryId || row.categoryId === query.categoryId) &&
        (!query.search ||
          [row.name, row.phone ?? ""].some((text) =>
            text.toLowerCase().includes(query.search!.toLowerCase()),
          )) &&
        (!query.balanceDirection ||
          (query.balanceDirection === "collect"
            ? balance(row.id) > 0
            : query.balanceDirection === "pay"
              ? balance(row.id) < 0
              : balance(row.id) === 0)),
    );
    rows.sort(
      (a, b) =>
        (query.sortOrder === "desc" ? -1 : 1) *
          (query.sortBy === "balance"
            ? balance(a.id) < balance(b.id)
              ? -1
              : balance(a.id) > balance(b.id)
                ? 1
                : 0
            : localCompare(
                query.sortBy === "name" ? a.name.toLowerCase() : a.createdAt,
                query.sortBy === "name" ? b.name.toLowerCase() : b.createdAt,
              )) || localCompare(a.id, b.id),
    );
    return C.partiesResponseSchema.parse({
      parties: localPage(rows, query).map((row) => ({
        ...C.partyListEntrySchema.strip().parse(row),
        ...(query.includeBalance === "true" ? { balancePaise: balance(row.id) } : {}),
      })),
      totalCount: rows.length,
      page: query.page,
      perPage: query.perPage,
    });
  }
  if (operation === "listCategories" || operation === "listFields") {
    const entity = operation === "listCategories" ? "party-category" : "party-custom-field";
    const query = C.partyDefinitionsQuerySchema.parse(input);
    const rows = model
      .all(entity, C.partyDefinitionSchema)
      .filter((row) => query.includeArchived === "true" || !row.archivedAt)
      .sort(
        (a, b) =>
          localCompare(a.name.toLowerCase(), b.name.toLowerCase()) || localCompare(a.id, b.id),
      );
    return {
      definitions: localPage(rows, query).map((row) => ({
        ...row,
        partyCount:
          entity === "party-category"
            ? parties.filter((p) => !p.archivedAt && p.categoryId === row.id).length
            : null,
      })),
      totalCount: rows.length,
      page: query.page,
      perPage: query.perPage,
    };
  }
  return undefined;
}

export function localBatchRows(model: LocalWorkspaceModel, itemId: string) {
  const item = model.item(itemId);
  if (item.tracking.mode !== "batch") localConflict("Choose an item with batch tracking.");
  return {
    item,
    batches: item.tracking.batches.map((batch) => ({
      ...batch,
      ...model.stockBalance(model.stockRows(itemId, batch.id)),
    })),
  };
}

export function readLocalInventory(
  model: LocalWorkspaceModel,
  operation: string,
  args: unknown[],
): unknown {
  const [input = {}, extra = {}] = args;
  if (operation === "listPricingParties") return readLocalParties(model, "list", args);
  if (operation === "pricingParty") return readLocalParties(model, "get", args);
  if (operation === "listGodowns")
    return {
      godowns: model
        .all("godown", C.godownSchema)
        .sort((a, b) =>
          a.id === "main"
            ? -1
            : b.id === "main"
              ? 1
              : localCompare(a.name.toLowerCase(), b.name.toLowerCase()) ||
                localCompare(a.id, b.id),
        ),
    };
  if (operation === "listCategories")
    return {
      categories: model
        .all("item-category", C.itemCategorySchema)
        .sort(
          (a, b) =>
            localCompare(a.name.toLowerCase(), b.name.toLowerCase()) || localCompare(a.id, b.id),
        ),
    };
  if (operation === "itemSettings")
    return {
      itemSettings: model.get(
        "item-settings",
        model.scope.businessId,
        C.itemSettingsResponseSchema.shape.itemSettings,
      ),
    };
  if (operation === "itemPricing") {
    const id = C.uuidSchema.parse(input);
    model.item(id);
    return {
      pricing: model.records.has(`item-pricing:${id}`)
        ? model.get("item-pricing", id, C.itemPricingSchema)
        : C.itemPricingSchema.parse({
            businessId: model.scope.businessId,
            itemId: id,
            version: 0,
            wholesale: null,
            partyPrices: [],
            updatedAt: null,
            updatedByUserId: null,
          }),
    };
  }
  if (operation === "itemActivity") {
    const id = C.uuidSchema.parse(input);
    model.item(id, false);
    return model.itemActivity(id);
  }
  if (operation === "balances" || operation === "history") {
    const query =
      operation === "balances"
        ? C.stockBalanceQuerySchema.parse(input)
        : C.stockHistoryQuerySchema.parse(input);
    model.item(query.itemId, false);
    if (query.godownId) model.godown(query.godownId);
    const rows = model
      .stockRows(query.itemId)
      .filter((row) => !query.godownId || row.godownId === query.godownId);
    if (operation === "balances") return { itemId: query.itemId, ...model.stockBalance(rows) };
    const { offset, limit } = C.stockHistoryQuerySchema.parse(input);
    rows.sort(
      (a, b) =>
        localCompare(b.date, a.date) ||
        localCompare(b.createdAt, a.createdAt) ||
        localCompare(b.id, a.id),
    );
    return {
      movements: rows.slice(offset, offset + limit),
      nextOffset: rows.length > offset + limit ? offset + limit : null,
    };
  }
  if (operation === "listBatches") {
    const query = C.itemBatchListQuerySchema.parse(input);
    const { item, batches } = localBatchRows(model, query.itemId);
    return {
      itemId: item.id,
      itemVersion: item.version,
      batches: batches.filter(
        (row) =>
          (!query.search || row.number.toLowerCase().includes(query.search.toLowerCase())) &&
          (query.status === "all" ||
            (query.status === "archived"
              ? !!row.archivedAt
              : !row.archivedAt &&
                (query.status === "active" ||
                  (query.status === "expired"
                    ? !!row.expiresOn && row.expiresOn < model.today()
                    : !row.expiresOn || row.expiresOn >= model.today())))),
      ),
    };
  }
  if (operation === "listSerials") {
    const { itemId } = C.itemSerialQuerySchema.parse(input);
    const item = model.item(itemId);
    if (item.tracking.mode !== "serial") localConflict("Choose a serialised item.");
    return {
      itemId,
      serials: item.tracking.serials.map((serial) => {
        const rows = model.stockRows(itemId).filter((row) => row.serialId === serial.id);
        const location = model.stockBalance(rows).balances.find((row) => row.qtyMilli === 1000);
        return {
          ...serial,
          status: !rows.length ? "unposted" : location ? "available" : "out",
          godownId: location?.godownId ?? null,
        };
      }),
    };
  }
  if (operation === "loadGodownStock") {
    const id = C.godownIdSchema.parse(input);
    model.godown(id);
    if (!Array.isArray(extra)) throw new Error("Choose inventory items.");
    return extra.flatMap<{
      itemId: string;
      batch: string | null;
      batchId?: string;
      quantity: number;
    }>((value) => {
      const item = model.item(C.uuidSchema.parse(value.id));
      if (item.tracking.mode === "batch")
        return localBatchRows(model, item.id)
          .batches.filter((row) => !row.archivedAt)
          .flatMap((batch) => {
            const quantity = batch.balances.find((row) => row.godownId === id)?.qtyMilli ?? 0;
            return quantity
              ? [{ itemId: item.id, batch: batch.number, batchId: batch.id, quantity }]
              : [];
          });
      const quantity = model.stockBalance(
        model.stockRows(item.id).filter((row) => row.godownId === id),
      ).totalQtyMilli;
      return quantity ? [{ itemId: item.id, batch: null, quantity }] : [];
    });
  }
  if (operation === "listItems" || operation === "searchItems") {
    const all = model.all("item", C.itemSchema).map((item) => {
      const stockQtyMilli = model.stockBalance(model.stockRows(item.id)).totalQtyMilli;
      return {
        ...item,
        stockQtyMilli,
        lowStock: item.lowStockAtMilli !== null && stockQtyMilli <= item.lowStockAtMilli,
      };
    });
    const active = all.filter((row) => !row.deletedAt);
    if (operation === "listItems")
      return {
        items: active.sort((a, b) => localCompare(a.name, b.name)),
        lowStockCount: active.filter((row) => row.lowStock).length,
      };
    const query = C.inventorySearchQuerySchema.parse(input);
    const categories = model.all("item-category", C.itemCategorySchema);
    const rows = all.filter(
      (row) =>
        (query.status === "all" ||
          (query.status === "archived" ? !!row.deletedAt : !row.deletedAt)) &&
        (!query.itemId || row.id === query.itemId) &&
        (!query.sku || row.sku?.toLowerCase() === query.sku.toLowerCase()) &&
        (!query.type || row.type === query.type) &&
        (!query.categoryId || row.categoryId === query.categoryId) &&
        (!query.lowStock || row.lowStock === (query.lowStock === "true")) &&
        (!query.search ||
          [
            row.name,
            row.sku ?? "",
            row.hsn ?? "",
            categories.find((c) => c.id === row.categoryId)?.name ?? "",
            ...row.customFields.map((f) => f.value),
            ...(row.tracking.mode === "batch"
              ? row.tracking.batches.filter((b) => !b.archivedAt).map((b) => b.number)
              : row.tracking.mode === "serial"
                ? row.tracking.serials.map((s) => s.number)
                : []),
          ].some((value) => value.toLowerCase().includes(query.search!.toLowerCase()))),
    );
    rows.sort(
      (a, b) =>
        (query.sortOrder === "desc" ? -1 : 1) *
          (query.sortBy === "stock"
            ? a.stockQtyMilli < b.stockQtyMilli
              ? -1
              : a.stockQtyMilli > b.stockQtyMilli
                ? 1
                : 0
            : localCompare(
                query.sortBy === "name" ? a.name.toLowerCase() : a.createdAt,
                query.sortBy === "name" ? b.name.toLowerCase() : b.createdAt,
              )) || localCompare(a.id, b.id),
    );
    const categoryIds = [
      ...new Set(active.map((row) => row.categoryId).filter((id): id is string => !!id)),
    ];
    return C.inventorySearchResponseSchema.parse({
      items: localPage(rows, query),
      page: query.page,
      perPage: query.perPage,
      totalCount: rows.length,
      ...(query.includeSummary === "true"
        ? {
            summary: {
              lowStockCount: active.filter((row) => row.lowStock).length,
              categoryCounts: categoryIds.map((categoryId) => ({
                categoryId,
                itemCount: active.filter((row) => row.categoryId === categoryId).length,
              })),
            },
          }
        : {}),
    });
  }
  return undefined;
}
