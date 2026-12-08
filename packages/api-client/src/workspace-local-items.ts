import * as C from "@pos/contracts";
import { LocalWorkspaceModel, localConflict, localInvalid } from "./workspace-local-model.ts";
import { readLocalInventory } from "./workspace-local-reads.ts";

export const localInventoryWrites = {
  updateItem: "item.update",
  removeItem: "item.delete",
  restoreItem: "item.restore",
  createCategory: "item-category.create",
  updateCategory: "item-category.update",
  saveItemSettings: "item-settings.patch",
  createGodown: "godown.create",
  patchGodown: "godown.patch",
  openingStock: "stock.opening",
  adjustStock: "stock.adjust",
  transfer: "stock.transfer",
  mutateBatch: "batch.mutate",
  convertToBatch: "batch.mutate",
  transferBatch: "batch.mutate",
  postSerialOpening: "serial.opening",
  patchItemPricing: "item-pricing.patch",
  putItemPartyPrice: "item-pricing.put-party",
  deleteItemPartyPrice: "item-pricing.delete-party",
} as const satisfies Record<string, C.LocalCommand["operation"]>;

const trackingLocations = (tracking: C.ItemTracking) =>
  tracking.mode === "batch"
    ? tracking.batches.flatMap((row) =>
        row.openingAllocations.map((allocation) => allocation.godownId),
      )
    : tracking.mode === "serial"
      ? tracking.serials.map((row) => row.openingGodownId)
      : [];

export function validateLocalItem(
  model: LocalWorkspaceModel,
  item: C.Item,
  old?: C.Item,
  changes?: C.UpdateItemInput,
) {
  if (
    (!old || !changes || changes.categoryId !== undefined) &&
    item.categoryId &&
    model.get("item-category", item.categoryId, C.itemCategorySchema).archived
  )
    localInvalid("Choose an active item category.");
  if (
    (!old || !changes || changes.sku !== undefined) &&
    item.sku &&
    model
      .all("item", C.itemSchema)
      .some(
        (row) =>
          row.id !== item.id &&
          !row.deletedAt &&
          row.sku?.toLowerCase() === item.sku!.toLowerCase(),
      )
  )
    localConflict("An active item already uses that code.");
  const issue = C.itemAlternativeUnitError(item.type, item.unit, item.alternativeUnit);
  if (issue) localInvalid(issue);
  if (
    item.type === "service" &&
    (item.tracking.mode !== "none" || item.lowStockAtMilli !== null || item.mrpPaise != null)
  )
    localInvalid("Services cannot track stock, MRP or low stock.");
  const settings = model.get(
    "item-settings",
    model.scope.businessId,
    C.itemSettingsResponseSchema.shape.itemSettings,
  ).values;
  if (!old || changes?.tracking !== undefined) {
    if (
      item.tracking.mode !== "none" &&
      !(item.tracking.mode === "batch" ? settings.batchingEnabled : settings.serialTrackingEnabled)
    )
      localConflict("Enable the selected tracking mode in Item Settings first.");
    if (item.tracking.mode === "batch")
      for (const batch of item.tracking.batches)
        for (const allocation of batch.openingAllocations) model.godown(allocation.godownId, true);
    if (item.tracking.mode === "serial")
      for (const serial of item.tracking.serials) model.godown(serial.openingGodownId, true);
  }
}

export function planLocalItem(
  model: LocalWorkspaceModel,
  operation: C.LocalCommand["operation"],
  id: string,
  input: unknown,
  relatedId?: string,
): C.LocalSave {
  const records: C.LocalRecord[] = [];
  let result: unknown;
  const references: string[] = [];
  const save = (entity: C.LocalRecord["entity"], resource: string, value: unknown) =>
    records.push(model.record(entity, resource, value));
  if (operation === "item.create") {
    const {
      mutationId: _mutationId,
      priceIsInclusive,
      salePriceIncludesTax,
      purchasePriceIncludesTax,
      ...fields
    } = C.createItemSchema.parse(input);
    if (model.records.has(`item:${id}`)) localConflict("Item ID already exists.");
    const basis = C.resolveItemTaxBasis(null, {
      priceIsInclusive,
      salePriceIncludesTax,
      purchasePriceIncludesTax,
    });
    const tracking =
      fields.tracking.mode === "batch"
        ? {
            ...fields.tracking,
            batches: fields.tracking.batches.map((row) => ({
              ...row,
              createdAt: model.now,
              archivedAt: null,
            })),
          }
        : fields.tracking;
    const item = C.itemSchema.parse({
      ...fields,
      tracking,
      businessId: model.scope.businessId,
      hsn: fields.hsn ?? null,
      priceIsInclusive: basis.salePriceIncludesTax ? 1 : 0,
      ...basis,
      mrpPaise: fields.mrpPaise ?? null,
      lowStockAtMilli: fields.lowStockAtMilli ?? null,
      version: 1,
      createdAt: model.now,
      updatedAt: model.now,
      deletedAt: null,
    });
    validateLocalItem(model, item);
    save("item", id, item);
    result = { item };
    references.push(
      item.categoryId ?? "",
      ...(item.tracking.mode !== "none" ? [model.scope.businessId] : []),
      ...trackingLocations(item.tracking),
    );
  } else if (
    operation === "item.update" ||
    operation === "item.delete" ||
    operation === "item.restore"
  ) {
    const old = model.item(id, operation !== "item.restore");
    const request = C.localCommandValidators[operation].parse(input);
    model.version(old.version, request.baseVersion);
    let item = { ...old, version: old.version + 1, updatedAt: model.now };
    if (operation === "item.update") {
      const {
        mutationId: _mutationId,
        baseVersion: _baseVersion,
        priceIsInclusive,
        salePriceIncludesTax,
        purchasePriceIncludesTax,
        ...changes
      } = C.updateItemSchema.parse(input);
      const basis = C.resolveItemTaxBasis(old, {
        priceIsInclusive,
        salePriceIncludesTax,
        purchasePriceIncludesTax,
      });
      item = C.itemSchema.parse({
        ...item,
        ...changes,
        priceIsInclusive: basis.salePriceIncludesTax ? 1 : 0,
        ...basis,
      });
      const activity = model.itemActivity(id);
      const trackingChanged = item.tracking.mode !== old.tracking.mode;
      if (
        (item.type !== old.type && old.tracking.mode !== "none") ||
        (trackingChanged && old.tracking.mode !== "none")
      )
        localConflict("Existing tracking mode cannot change.");
      if (
        (trackingChanged || item.type !== old.type || item.unit !== old.unit) &&
        activity.hasStockActivity
      )
        localConflict("Stock history locks item type, unit and tracking.");
      if ((item.type !== old.type || item.unit !== old.unit) && activity.hasInvoiceActivity)
        localConflict("Invoice history locks item type and unit.");
      if (changes.tracking?.mode === "batch") {
        const oldBatches = old.tracking.mode === "batch" ? old.tracking.batches : [];
        if (
          model.stockRows(id).some((row) => row.batchId) ||
          oldBatches.some((row) => row.archivedAt)
        )
          localConflict("Use batch operations to change posted or archived batches.");
        item.tracking = {
          mode: "batch",
          batches: changes.tracking.batches.map((row) => ({
            ...row,
            createdAt: oldBatches.find((prior) => prior.id === row.id)?.createdAt ?? model.now,
            archivedAt: null,
          })),
        };
      }
      if (
        changes.tracking?.mode === "serial" &&
        old.tracking.mode === "serial" &&
        model.stockRows(id).some((row) => row.serialId)
      ) {
        const incoming = changes.tracking.serials;
        if (
          old.tracking.serials.some(
            (row) =>
              !incoming.some(
                (next) =>
                  next.id === row.id &&
                  next.number === row.number &&
                  next.openingGodownId === row.openingGodownId,
              ),
          )
        )
          localConflict("Retain posted serial identities and opening locations.");
      }
      validateLocalItem(model, item, old, C.updateItemSchema.parse(input));
      if (changes.tracking !== undefined)
        references.push(
          ...trackingLocations(item.tracking),
          ...(item.tracking.mode !== "none" ? [model.scope.businessId] : []),
        );
    } else {
      if (operation === "item.delete") {
        if (model.stockBalance(model.stockRows(id)).balances.some((row) => row.qtyMilli !== 0))
          localConflict("Reconcile stock at every godown before archiving.");
        item.deletedAt = model.now;
      } else {
        if (!old.deletedAt) localConflict("Item is already active.");
        item.deletedAt = null;
        validateLocalItem(model, item, old);
      }
    }
    save("item", id, item);
    references.push(item.categoryId ?? "");
    result = operation === "item.delete" ? null : { item };
  } else if (operation === "item-category.create" || operation === "item-category.update") {
    const creating = operation === "item-category.create";
    const request = creating
      ? C.createItemCategorySchema.parse(input)
      : C.updateItemCategorySchema.parse(input);
    const old = creating ? null : model.get("item-category", id, C.itemCategorySchema);
    if (creating && model.records.has(`item-category:${id}`))
      localConflict("Category ID already exists.");
    if (old && "baseVersion" in request) model.version(old.version, request.baseVersion);
    const category = C.itemCategorySchema.parse({
      ...old,
      id,
      name: request.name ?? old?.name,
      version: (old?.version ?? 0) + 1,
      archived: "archived" in request ? (request.archived ?? old?.archived ?? false) : (old?.archived ?? false),
    });
    if (
      !category.archived &&
      model
        .all("item-category", C.itemCategorySchema)
        .some(
          (row) =>
            row.id !== id &&
            !row.archived &&
            row.name.toLowerCase() === category.name.toLowerCase(),
        )
    )
      localConflict("An active category already has this name.");
    if (
      category.archived &&
      !old?.archived &&
      model.all("item", C.itemSchema).some((row) => row.categoryId === id && !row.deletedAt)
    )
      localConflict("Unassign active items before archiving this category.");
    save("item-category", id, category);
    result = { category };
  } else if (operation === "godown.create" || operation === "godown.patch") {
    if (id === "main") localInvalid("Main Godown cannot be changed.");
    const creating = operation === "godown.create";
    const request = creating ? C.createGodownSchema.parse(input) : C.patchGodownSchema.parse(input);
    const old = creating ? null : model.godown(id);
    if (creating && model.records.has(`godown:${id}`)) localConflict("Godown ID already exists.");
    if (old && "baseVersion" in request) model.version(old.version, request.baseVersion);
    const godown = C.godownSchema.parse({
      ...old,
      id,
      name: request.name ?? old?.name,
      address: request.address === undefined ? (old?.address ?? null) : request.address,
      version: (old?.version ?? 0) + 1,
      archived: "archived" in request ? (request.archived ?? old?.archived ?? false) : (old?.archived ?? false),
    });
    if (
      godown.name.toLowerCase() === "main godown" ||
      (!godown.archived &&
        model
          .all("godown", C.godownSchema)
          .some(
            (row) =>
              row.id !== id &&
              !row.archived &&
              row.name.toLowerCase() === godown.name.toLowerCase(),
          ))
    )
      localConflict("An active godown already has this name.");
    if (
      godown.archived &&
      !old?.archived &&
      model
        .all("item", C.itemSchema)
        .some(
          (item) =>
            model.stockBalance(model.stockRows(item.id).filter((row) => row.godownId === id))
              .totalQtyMilli !== 0,
        )
    )
      localConflict("Reconcile all stock before archiving this godown.");
    save("godown", id, godown);
    result = { godown };
  } else if (operation === "item-settings.patch") {
    const request = C.patchItemSettingsSchema.parse(input);
    const old = model.get("item-settings", id, C.itemSettingsResponseSchema.shape.itemSettings);
    model.version(old.version, request.baseVersion);
    const values = C.mergeItemSettings(old.values, request.changes);
    if (!values) localInvalid("Use unique custom field names and keep at most 100 definitions.");
    const itemSettings = {
      ...old,
      values,
      version: old.version + 1,
      updatedAt: model.now,
      updatedByUserId: model.scope.userId,
    };
    save("item-settings", id, itemSettings);
    result = { itemSettings };
  } else if (operation.startsWith("item-pricing.")) {
    const old = C.itemPricingResponseSchema.parse(
      readLocalInventory(model, "itemPricing", [id]),
    ).pricing;
    const request = C.localCommandValidators[operation].parse(input);
    if (!("baseVersion" in request)) localInvalid("Expected pricing version.");
    model.version(old.version, request.baseVersion);
    const pricing = {
      ...old,
      version: old.version + 1,
      updatedAt: model.now,
      updatedByUserId: model.scope.userId,
    };
    if (operation === "item-pricing.patch")
      pricing.wholesale = C.patchItemPricingSchema.parse(input).wholesale;
    else {
      const partyId = C.uuidSchema.parse(relatedId);
      const prior = pricing.partyPrices.find((row) => row.partyId === partyId);
      if (operation === "item-pricing.delete-party" && !prior)
        localConflict("Party price not found.");
      pricing.partyPrices = pricing.partyPrices.filter((row) => row.partyId !== partyId);
      if (operation === "item-pricing.put-party") {
        model.party(partyId, true);
        const request = C.putItemPartyPriceSchema.parse(input);
        pricing.partyPrices.push({
          partyId,
          pricePaise: request.pricePaise,
          priceIncludesTax: request.priceIncludesTax,
        });
        references.push(partyId);
      }
      pricing.partyPrices.sort((a, b) => a.partyId.localeCompare(b.partyId));
    }
    if (
      model.item(id).tracking.mode === "batch" &&
      ((pricing.wholesale &&
        C.canonicalJson(pricing.wholesale) !== C.canonicalJson(old.wholesale)) ||
        pricing.partyPrices.some(
          (row) =>
            !old.partyPrices.some((prior) => C.canonicalJson(prior) === C.canonicalJson(row)),
        ))
    )
      localConflict("Wholesale and party prices are not supported for batched items.");
    save("item-pricing", id, pricing);
    result = { pricing };
  } else localInvalid("Unsupported inventory metadata operation.");
  return model.command(operation, id, input, records, [], [], result, references, relatedId);
}
