import * as C from "@pos/contracts";
import {
  LocalWorkspaceModel,
  localConflict,
  localInvalid,
  localRequired,
} from "./workspace-local-model.ts";

export function planLocalStock(
  model: LocalWorkspaceModel,
  operation: C.LocalCommand["operation"],
  id: string,
  input: unknown,
): C.LocalSave {
  const stock: C.LocalSave["stock"] = [];
  const records: C.LocalRecord[] = [];
  const references: string[] = [];
  let result: unknown;
  const mutationId = C.uuidSchema.parse((input as { mutationId?: string })?.mutationId);
  const movement = (
    itemId: string,
    godownId: string,
    qtyMilli: number,
    date: string,
    reason: string,
    note: string | null = null,
    batchId?: string,
    serialId?: string,
  ) => {
    model.dated(date);
    model.godown(godownId, true);
    references.push(itemId, godownId);
    stock.push(
      C.stockMovementSchema.parse({
        id: model.newId(),
        itemId,
        godownId,
        qtyMilli,
        date,
        reason,
        note: note || null,
        batchId: batchId ?? null,
        serialId: serialId ?? null,
        refId: mutationId,
        createdAt: model.now,
      }),
    );
  };
  const untracked = (itemId: string) => {
    const item = model.item(itemId);
    if (item.type !== "product" || item.tracking.mode !== "none")
      localConflict("Choose an untracked product for this stock operation.");
  };
  if (operation === "stock.opening" || operation === "stock.adjust") {
    const request = (
      operation === "stock.opening" ? C.openingStockSchema : C.adjustStockSchema
    ).parse(input);
    untracked(request.itemId);
    if (
      operation === "stock.opening" &&
      model.stockRows(request.itemId).some((row) => row.godownId === request.godownId)
    )
      localConflict("Opening stock requires a location without movement history.");
    movement(
      request.itemId,
      request.godownId,
      request.qtyMilli,
      request.date,
      operation === "stock.opening" ? "opening" : "adjustment",
      request.note,
    );
  } else if (operation === "stock.transfer") {
    const request = C.transferStockSchema.parse(input);
    for (const line of request.lines) {
      untracked(line.itemId);
      movement(
        line.itemId,
        request.fromGodownId,
        -line.qtyMilli,
        request.date,
        "transfer",
        request.note,
      );
      movement(
        line.itemId,
        request.toGodownId,
        line.qtyMilli,
        request.date,
        "transfer",
        request.note,
      );
    }
  } else if (operation === "serial.opening") {
    const request = C.itemSerialOpeningSchema.parse(input);
    const item = model.item(id);
    if (item.tracking.mode !== "serial") localInvalid("Choose a serialised item.");
    for (const serialId of request.serialIds) {
      const serial = localRequired(item.tracking.serials.find((row) => row.id === serialId));
      if (model.stockRows(id).some((row) => row.serialId === serialId))
        localConflict("Serial opening stock is already posted.");
      movement(
        id,
        serial.openingGodownId,
        1000,
        request.date,
        "opening",
        null,
        undefined,
        serialId,
      );
    }
  } else if (operation === "batch.mutate") {
    const request = C.itemBatchMutationSchema.parse(input);
    const item = model.item(id);
    if ("baseVersion" in request) model.version(item.version, request.baseVersion);
    const batchId =
      request.action === "save" || request.action === "convert"
        ? request.batch.id
        : request.batchId;
    const current =
      item.tracking.mode === "batch"
        ? item.tracking.batches.find((row) => row.id === batchId)
        : undefined;
    let batch: ReturnType<typeof C.itemBatchSchema.parse>;
    let itemVersion = item.version;
    const rows = model.stockRows(id, batchId);
    const balances = model.stockBalance(rows);
    if (current?.archivedAt) localConflict("Batch is archived.");
    if (request.action === "convert") {
      model.dated(request.date);
      if (item.type !== "product" || item.tracking.mode !== "none")
        localConflict("Only an untracked product can be converted.");
      const pricing = model.records.get(`item-pricing:${id}`);
      if (pricing) {
        const values = C.itemPricingSchema.parse(pricing.value);
        if (values.wholesale || values.partyPrices.length)
          localConflict("Clear wholesale and party prices before conversion.");
      }
      const plain = model.stockRows(id).filter((row) => !row.batchId && !row.serialId);
      const locations = model.stockBalance(plain).balances;
      if (plain.some((row) => row.date > request.date) || locations.some((row) => row.qtyMilli < 0))
        localConflict("Reconcile negative stock and choose a date after existing movements.");
      const allocations = locations.filter((row) => row.qtyMilli > 0);
      if (!allocations.length) localConflict("Conversion requires positive stock.");
      batch = C.itemBatchSchema.parse({
        ...request.batch,
        openingDate: request.date,
        openingAllocations: allocations,
        createdAt: model.now,
        archivedAt: null,
      });
      for (const row of allocations) {
        movement(id, row.godownId, -row.qtyMilli, request.date, "batch_conversion", request.note);
        movement(
          id,
          row.godownId,
          row.qtyMilli,
          request.date,
          "batch_conversion",
          request.note,
          batchId,
        );
      }
    } else {
      if (item.tracking.mode !== "batch") localConflict("Choose a batch-tracked item.");
      if (request.action === "save") {
        batch = C.itemBatchSchema.parse({
          ...request.batch,
          createdAt: current?.createdAt ?? model.now,
          archivedAt: null,
        });
        if (
          rows.length &&
          current &&
          (batch.openingDate !== current.openingDate ||
            C.canonicalJson(
              [...batch.openingAllocations].sort((a, b) => a.godownId.localeCompare(b.godownId)),
            ) !==
              C.canonicalJson(
                [...current.openingAllocations].sort((a, b) =>
                  a.godownId.localeCompare(b.godownId),
                ),
              ))
        )
          localConflict("Posted opening stock cannot change.");
        if (batch.openingDate) model.dated(batch.openingDate);
        if (!rows.length)
          for (const row of batch.openingAllocations)
            movement(
              id,
              row.godownId,
              row.qtyMilli,
              localRequired(batch.openingDate),
              "opening",
              null,
              batchId,
            );
      } else {
        batch = localRequired(current);
        model.dated(request.date);
        if (rows.some((row) => row.date > request.date))
          localConflict("Date cannot precede the latest batch movement.");
        if (request.action === "transfer") {
          if (
            (balances.balances.find((row) => row.godownId === request.fromGodownId)?.qtyMilli ??
              0) < request.qtyMilli
          )
            localConflict("Insufficient batch stock in the source godown.");
          movement(
            id,
            request.fromGodownId,
            -request.qtyMilli,
            request.date,
            "transfer",
            request.note,
            batchId,
          );
          movement(
            id,
            request.toGodownId,
            request.qtyMilli,
            request.date,
            "transfer",
            request.note,
            batchId,
          );
        } else {
          if (rows.some((row) => ["sale", "purchase", "batch_conversion"].includes(row.reason)))
            localConflict("Batches with invoice or conversion history cannot be archived.");
          const remaining = balances.balances.filter((row) => row.qtyMilli !== 0);
          if (remaining.length && !request.writeOffStock)
            localConflict("Reconcile stock or confirm its write-off.");
          for (const row of remaining)
            movement(
              id,
              row.godownId,
              -row.qtyMilli,
              request.date,
              "batch_write_off",
              request.note,
              batchId,
            );
          batch = { ...batch, archivedAt: model.now };
        }
      }
    }
    if (request.action !== "transfer") {
      const prior = item.tracking.mode === "batch" ? item.tracking.batches : [];
      const tracking = C.itemTrackingSchema.parse({
        mode: "batch",
        batches: [...prior.filter((row) => row.id !== batchId), batch],
      });
      itemVersion++;
      records.push(
        model.record("item", id, { ...item, tracking, version: itemVersion, updatedAt: model.now }),
      );
    }
    result = {
      movements: stock,
      batch: {
        ...batch,
        ...model.stockBalance([...rows, ...stock.filter((row) => row.batchId === batchId)]),
      },
      itemVersion,
    };
    references.push(id);
  } else localInvalid("Unsupported stock operation.");
  result ??= { movements: stock };
  // Validate the complete projection before committing its pending effects.
  for (const itemId of new Set(stock.map((row) => row.itemId)))
    model.stockBalance([
      ...model.stockRows(itemId),
      ...stock.filter((row) => row.itemId === itemId),
    ]);
  return model.command(operation, id, input, records, stock, [], result, references);
}
