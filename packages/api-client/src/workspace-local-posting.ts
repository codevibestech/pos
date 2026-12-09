import * as C from "@pos/contracts";
import {
  sumPaise,
  transactionBalanceEffect,
  transactionDirections,
  QTY_SCALE,
  invoiceDueDate,
} from "@pos/domain";
import { LocalWorkspaceModel, localConflict, localInvalid } from "./workspace-local-model.ts";
import { financialSources, financialTimestampDay } from "./workspace-financial-sources.ts";
import { readLocalFinancials } from "./workspace-local-financials.ts";
import { prepareInvoiceSnapshot, prepareReturnSnapshot } from "./financial-preparation.ts";
import { resolveFinancialDraft } from "./financial-draft.ts";

type Document = C.PostedTransaction;
const invoiceKind = (kind: string) => kind === "sale" || kind === "purchase";
const paymentKind = (kind: string) => kind === "payment-in" || kind === "payment-out";
const zeroTotals = {
  taxablePaise: 0,
  cgstPaise: 0,
  sgstPaise: 0,
  igstPaise: 0,
  cessPaise: 0,
  subTotalPaise: 0,
  roundOffPaise: 0,
  totalPaise: 0,
};
const view = (model: LocalWorkspaceModel, id: string) =>
  C.transactionResponseSchema.parse(readLocalFinancials(model, "transaction", [id]));
const active = (model: LocalWorkspaceModel, id: string) => {
  const result = view(model, id);
  if (result.cancellation) localConflict("Transaction is cancelled.");
  return result.transaction;
};
function checkBanks(model: LocalWorkspaceModel, payments: Document["payments"]) {
  for (const part of payments)
    if (
      part.bankAccountId &&
      model.get("bank-account", part.bankAccountId, C.bankAccountSchema).archivedAt
    )
      localConflict("Choose an active business bank account.");
}
function prepare(
  model: LocalWorkspaceModel,
  request: ReturnType<typeof C.createTransactionSchema.parse>,
  deviceId: string,
  adjustment = 0,
  shippingOverride?: C.PartyShippingAddress,
) {
  checkBanks(model, request.payments);
  return prepareInvoiceSnapshot({
    request,
    contact: model.party(request.partyId, true),
    catalogue: request.lines.map((row) => model.item(row.itemId)),
    ctx: { ...model.scope, deviceId },
    businessState: model.get("business", model.scope.businessId, C.businessProfileSchema).stateCode,
    today: model.today(),
    now: model.now,
    balancePaise: model.balance(request.partyId, model.today()),
    creditBalanceAdjustment: adjustment,
    ...(shippingOverride ? { shippingOverride } : {}),
  });
}
/** Latest append-only settlement/reversal touching an invoice or payment. */
function latest(model: LocalWorkspaceModel, id: string) {
  const { documents, cancelled, allocations } = financialSources(model);
  const related = documents.filter((row) => row.sourceId === id);
  const linked = allocations.filter((row) => row.paymentId === id || row.transactionId === id);
  return [
    ...model
      .all("transaction-revision", C.invoiceRevisionFactSchema)
      .filter((row) => row.transactionId === id)
      .map((row) => row.effectiveDate),
    ...related.flatMap((row) => [
      row.date,
      ...(cancelled.has(row.id) ? [cancelled.get(row.id)!.date] : []),
    ]),
    ...linked.flatMap((row) => [
      row.date ?? financialTimestampDay(row.createdAt),
      ...(cancelled.has(row.paymentId) ? [cancelled.get(row.paymentId)!.date] : []),
    ]),
  ]
    .sort()
    .at(-1);
}
/** Validate and project stock serially, including reversals before replacement allocations. */
function stockEffects(
  model: LocalWorkspaceModel,
  document: Document,
  refId: string,
  date: string,
  reason: string,
  direction: number,
  stock: C.LocalSave["stock"],
) {
  model.dated(date);
  if (!direction) return;
  for (const line of document.lines) {
    if (line.itemTypeSnapshot === "service") continue;
    const all = () => [...model.stock, ...stock].filter((row) => row.itemId === line.itemId);
    const conversion = all().find(
      (row) => row.reason === "batch_conversion" && row.batchId && row.qtyMilli > 0,
    );
    const allocations = line.serialSelections
      ? line.serialSelections.map((row) => ({ ...row, batchId: null, qtyMilli: QTY_SCALE }))
      : (
          line.stockAllocations ?? [
            {
              godownId: C.MAIN_GODOWN,
              batchId: null,
              qtyMilli: line.stockQtyMilli ?? line.qtyMilli,
            },
          ]
        ).map((row) => ({ ...row, serialId: null }));
    for (const allocation of allocations) {
      const serialId = allocation.serialId,
        batchId = serialId ? null : (allocation.batchId ?? conversion?.batchId ?? null);
      if (!serialId && conversion && date < conversion.date)
        localConflict("Stock changes cannot precede batch conversion.");
      const rows = all().filter((row) =>
        serialId
          ? row.serialId === serialId
          : !row.serialId &&
            (row.batchId ?? null) === batchId &&
            row.godownId === allocation.godownId,
      );
      const strict = serialId || line.stockAllocations || conversion;
      if (strict && rows.some((row) => row.date > date))
        localConflict("Date precedes the latest selected stock movement.");
      if (serialId) {
        const total = sumPaise(rows.map((row) => row.qtyMilli)),
          location = sumPaise(
            rows.filter((row) => row.godownId === allocation.godownId).map((row) => row.qtyMilli),
          );
        if (direction < 0 && (total !== QTY_SCALE || location !== QTY_SCALE))
          localConflict("Selected serial is unavailable at this godown.");
        if (direction > 0 && total !== 0) localConflict("Serial is already in stock.");
        if (direction > 0 || reason === "sale") model.godown(allocation.godownId, true);
      } else if (strict) {
        model.godown(allocation.godownId, true);
        if (direction < 0 && sumPaise(rows.map((row) => row.qtyMilli)) < allocation.qtyMilli)
          localConflict("Insufficient stock at the selected godown and batch.");
      }
      stock.push(
        C.stockMovementSchema.parse({
          id: model.newId(),
          itemId: line.itemId,
          godownId: allocation.godownId,
          batchId,
          serialId,
          qtyMilli: direction * allocation.qtyMilli,
          date,
          reason,
          refId,
          note: null,
          createdAt: model.now,
        }),
      );
    }
  }
}
export function financialMetadata(model: LocalWorkspaceModel, transaction: Document) {
  const business = model.get("business", model.scope.businessId, C.businessProfileSchema),
    invoiceSettings = model.get(
      "invoice-settings",
      model.scope.businessId,
      C.invoiceSettingsSchema,
    );
  const ids = new Set([
    ...transaction.payments.flatMap((row) => (row.bankAccountId ? [row.bankAccountId] : [])),
    ...[invoiceSettings.bankAccountId, invoiceSettings.paymentQrBankAccountId].filter(
      (id): id is string => Boolean(id),
    ),
  ]);
  return {
    business,
    invoiceSettings,
    bankAccounts: [...ids].sort().map((id) => model.get("bank-account", id, C.bankAccountSchema)),
  };
}
/** Renderer supplies intentions only; native code supplies number and registered device. */
export function buildFinancialCommand(
  model: LocalWorkspaceModel,
  intent: C.FinancialIntent,
  device: { deviceId: string; counterCode: string },
  number?: string,
): C.LocalCommand {
  const { operation, input } = intent;
  let op: (typeof C.financialCommandOperations)[number],
    resourceId: string,
    payload: Record<string, unknown>;
  if (operation === "invoice.issue") {
    const { mutationId, ...draft } = input;
    const preview = previewLocalInvoice(model, draft, device.deviceId);
    if (!preview.canPost) localConflict(preview.issues.map((row) => row.message).join(" "));
    op = "transaction.create";
    resourceId = input.id;
    payload = { ...preview.input, mutationId, number };
  } else if (operation === "payment.issue" || operation === "return.issue") {
    op = operation === "payment.issue" ? "transaction.payment" : "transaction.return";
    resourceId = input.id;
    payload = { ...input, number };
  } else {
    op = operation === "payment.allocate" ? "transaction.allocate" : operation;
    resourceId = intent.transactionId;
    payload = { ...input };
  }
  if (op === "transaction.allocate") payload.date ??= model.today();
  if (op === "transaction.payment" || op === "transaction.allocate")
    payload.allocationIds = (payload.allocations as unknown[]).map(() => model.newId());
  // Compute once without an issued assertion, then retain that immutable exact result.
  const planned = planFinancial(model, op, resourceId, payload, device.deviceId);
  const issued = C.financialIssueSchema.parse({
    id: op === "transaction.allocate" ? input.mutationId : payload.id,
    operation: op,
    issuedAt: model.now,
    ...device,
    transaction: planned.transaction,
    ...financialMetadata(model, planned.transaction),
  });
  return C.localCommandSchema.parse({
    operation: op,
    resourceId,
    mutationId: input.mutationId,
    payload: { ...payload, issued },
  });
}
function planFinancial(
  model: LocalWorkspaceModel,
  operation: (typeof C.financialCommandOperations)[number],
  id: string,
  payload: Record<string, unknown>,
  deviceId: string,
) {
  const records: C.LocalRecord[] = [],
    stock: C.LocalSave["stock"] = [],
    ledger: C.LocalSave["ledger"] = [];
  let transaction: Document, result: unknown;
  const refs: string[] = [model.scope.businessId];
  const ledgerEffect = (
    document: Document,
    referenceId: string,
    date: string,
    amountPaise: number,
    kind: string,
    note: string,
  ) =>
    ledger.push(
      C.localLedgerFactSchema.parse({
        id: model.newId(),
        partyId: document.partyId,
        date,
        amountPaise,
        kind,
        referenceId,
        note: note || null,
        source: "ledger",
        createdAt: model.now,
      }),
    );
  const post = (document: Document) => {
    if (model.records.has(`transaction:${document.id}`))
      localConflict("Transaction ID is already in use.");
    if (financialSources(model).documents.some((row) => row.number === document.number))
      localConflict("Document number is already in use.");
    records.push(model.record("transaction", document.id, document));
    ledgerEffect(
      document,
      document.id,
      document.date,
      document.balanceEffectPaise,
      document.kind,
      document.note,
    );
    stockEffects(
      model,
      document,
      document.id,
      document.date,
      document.kind,
      transactionDirections[document.kind].stock,
      stock,
    );
  };
  const allocate = (
    payment: Document,
    rows: ReturnType<typeof C.allocatePaymentSchema.parse>["allocations"],
    ids: string[],
    date: string,
  ) => {
    model.dated(date);
    if (!paymentKind(payment.kind)) localInvalid("Choose a standalone payment.");
    const used = C.transactionResponseSchema.parse(view(model, payment.id)).unallocatedPaise;
    const available =
      payment.id === id && operation === "transaction.payment" ? payment.totals.totalPaise : used;
    const total = sumPaise(rows.map((row) => row.amountPaise));
    if (total > available) localConflict("Allocations exceed the available payment.");
    if (rows.length !== ids.length || new Set(ids).size !== ids.length)
      localInvalid("Allocation IDs must match the request.");
    if (latest(model, payment.id) && date < latest(model, payment.id)!)
      localConflict("Allocation precedes existing payment history.");
    for (const [index, row] of rows.entries()) {
      const target = active(model, row.transactionId),
        status = view(model, target.id);
      refs.push(target.id);
      if (
        payment.partyId !== target.partyId ||
        target.kind !== (payment.kind === "payment-in" ? "sale" : "purchase")
      )
        localInvalid("Allocate to an invoice of the same party and direction.");
      if (date < payment.date || date < target.date)
        localInvalid("Allocation date cannot precede its documents.");
      if (latest(model, target.id) && date < latest(model, target.id)!)
        localConflict("Allocation precedes invoice history.");
      if (row.amountPaise > status.remainingPaise)
        localConflict("Allocation exceeds active invoice pending amount.");
      if (model.records.has(`payment-allocation:${ids[index]}`))
        localConflict("Allocation ID is already in use.");
      records.push(
        model.record("payment-allocation", ids[index]!, {
          ...row,
          id: ids[index],
          paymentId: payment.id,
          date,
          createdAt: model.now,
        }),
      );
    }
    return C.paymentAllocationResponseSchema.parse({
      paymentId: payment.id,
      allocatedPaise: sumPaise([payment.totals.totalPaise, -available, total]),
      unallocatedPaise: sumPaise([available, -total]),
    });
  };
  if (operation === "transaction.create") {
    const request = C.createTransactionSchema.parse(payload);
    transaction = prepare(model, request, deviceId);
    post(transaction);
  } else if (operation === "transaction.payment") {
    const { allocationIds: _ids, ...paymentRequest } = payload;
    const request = C.createTransactionPaymentSchema.parse(paymentRequest),
      contact = model.party(request.partyId, true);
    model.dated(request.date);
    checkBanks(model, request.payments);
    const amount = sumPaise(request.payments.map((row) => row.amountPaise));
    transaction = C.postedTransactionSchema.parse({
      id: request.id,
      businessId: model.scope.businessId,
      createdByUserId: model.scope.userId,
      deviceId,
      kind: request.kind,
      number: request.number,
      date: request.date,
      partyId: contact.id,
      partyNameSnapshot: contact.name,
      partyGstinSnapshot: contact.gstin,
      partyAddressSnapshot: contact.address,
      dueDate: null,
      supplyType: null,
      sourceId: null,
      note: request.note,
      lines: [],
      payments: request.payments,
      totals: { ...zeroTotals, subTotalPaise: amount, totalPaise: amount },
      balanceEffectPaise: transactionBalanceEffect(request.kind, amount),
      createdAt: model.now,
    });
    // userId belongs to scope, not to a persisted transaction.
    post(transaction);
    // New payment has no prior allocations: use a staged document for normal view logic.
    const status = allocateNewPayment(
      model,
      transaction,
      request,
      payload.allocationIds as string[],
      records,
      refs,
    );
    result = status;
  } else if (operation === "transaction.return") {
    const request = C.createTransactionReturnSchema.parse(payload),
      source = active(model, request.sourceId);
    model.dated(request.date);
    model.party(source.partyId, true);
    refs.push(source.id);
    if (!invoiceKind(source.kind)) localInvalid("Returns require an original invoice.");
    if (
      request.date < source.date ||
      model
        .all("transaction-revision", C.invoiceRevisionFactSchema)
        .some((row) => row.transactionId === source.id && row.effectiveDate > request.date)
    )
      localConflict("Return date precedes the original invoice or latest revision.");
    const data = financialSources(model);
    transaction = prepareReturnSnapshot({
      source,
      prior: data.documents.filter(
        (row) => row.sourceId === source.id && !data.cancelled.has(row.id),
      ),
      request,
      ctx: { userId: model.scope.userId, deviceId },
      now: model.now,
    });
    post(transaction);
  } else {
    transaction = active(model, id);
    refs.push(id);
    const source = transaction;
    if (operation === "transaction.allocate") {
      const { allocationIds: _ids, ...allocationRequest } = payload;
      const request = C.allocatePaymentSchema.parse(allocationRequest);
      result = allocate(
        transaction,
        request.allocations,
        payload.allocationIds as string[],
        request.date ?? model.today(),
      );
    } else if (operation === "transaction.cancel") {
      const request = C.cancelTransactionSchema.parse(payload);
      model.dated(request.date);
      if (request.date < source.date || (latest(model, id) && request.date < latest(model, id)!))
        localConflict("Cancellation precedes document history.");
      const data = financialSources(model);
      if (
        invoiceKind(source.kind) &&
        (data.documents.some((row) => row.sourceId === id && !data.cancelled.has(row.id)) ||
          data.allocations.some(
            (row) => row.transactionId === id && !data.cancelled.has(row.paymentId),
          ))
      )
        localConflict("Cancel linked returns and allocated payments first.");
      records.push(
        model.record("transaction-cancellation", request.id, {
          id: request.id,
          date: request.date,
          reason: request.reason,
          transactionId: id,
          createdAt: model.now,
        }),
      );
      ledgerEffect(
        source,
        request.id,
        request.date,
        -source.balanceEffectPaise,
        "reversal",
        request.reason,
      );
      stockEffects(
        model,
        source,
        request.id,
        request.date,
        "reversal",
        -transactionDirections[source.kind].stock,
        stock,
      );
    } else {
      const request = C.reviseInvoiceSchema.parse(payload);
      model.dated(request.effectiveDate);
      model.version(source.version, request.baseVersion);
      if (source.kind !== "sale") localInvalid("Only sales invoices support revisions.");
      if (
        request.effectiveDate < source.date ||
        (latest(model, id) && request.effectiveDate < latest(model, id)!)
      )
        localConflict("Revision precedes invoice history.");
      const data = financialSources(model);
      if (
        source.payments.length ||
        data.documents.some((row) => row.sourceId === id) ||
        data.allocations.some(
          (row) => row.transactionId === id && !data.cancelled.has(row.paymentId),
        )
      )
        localConflict(
          "Invoice edits require no initial payments, active allocations or return history.",
        );
      const lines = request.invoice.lines.map((line) => {
        const original = source.lines.find(
            (row) => row.id === line.id && row.itemId === line.itemId,
          ),
          conversion = model.stock.find(
            (row) =>
              row.itemId === line.itemId &&
              row.reason === "batch_conversion" &&
              row.batchId &&
              row.qtyMilli > 0,
          );
        if (
          !original ||
          original.itemTypeSnapshot === "service" ||
          original.serialSelections ||
          original.stockAllocations?.every((row) => row.batchId !== null) ||
          line.stockAllocations?.every((row) => row.batchId !== null) ||
          !conversion
        )
          return line;
        const allocations =
          line.stockAllocations ??
          (original.stockAllocations
            ? undefined
            : [{ godownId: C.MAIN_GODOWN, batchId: null, qtyMilli: line.qtyMilli }]);
        return allocations
          ? {
              ...line,
              stockAllocations: allocations.map((row) => ({
                ...row,
                batchId: row.batchId ?? conversion.batchId,
              })),
            }
          : line;
      });
      const externalShipping =
        source.shippingAddressId === null
          ? (source.shippingAddressSnapshot ?? undefined)
          : undefined;
      if (externalShipping && request.invoice.shippingAddressId)
        localInvalid("Preserve the original online order delivery address.");
      const prepared = prepare(
        model,
        C.createTransactionSchema.parse({
          ...request.invoice,
          lines,
          id,
          mutationId: request.mutationId,
          number: source.number,
          date: source.date,
          kind: "sale",
          partyId: source.partyId,
          payments: [],
        }),
        deviceId,
        -source.balanceEffectPaise,
        externalShipping,
      );
      transaction = C.postedTransactionSchema.parse({
        ...prepared,
        lines: prepared.lines.map((line) =>
          line.itemTypeSnapshot !== "service" && !line.stockAllocations && !line.serialSelections
            ? {
                ...line,
                stockAllocations: [
                  {
                    godownId: C.MAIN_GODOWN,
                    batchId: null,
                    qtyMilli: line.stockQtyMilli ?? line.qtyMilli,
                  },
                ],
              }
            : line,
        ),
        version: source.version + 1,
        createdAt: source.createdAt,
        createdByUserId: source.createdByUserId,
        deviceId: source.deviceId,
      });
      stockEffects(
        model,
        source,
        request.id,
        request.effectiveDate,
        "invoice-edit-reversal",
        1,
        stock,
      );
      stockEffects(model, transaction, request.id, request.effectiveDate, "sale", -1, stock);
      ledgerEffect(
        source,
        request.id,
        request.effectiveDate,
        sumPaise([transaction.balanceEffectPaise, -source.balanceEffectPaise]),
        "invoice-edit",
        request.reason,
      );
      records.push(
        model.record("transaction-revision", request.id, {
          id: request.id,
          transactionId: id,
          version: transaction.version,
          effectiveDate: request.effectiveDate,
          reason: request.reason,
          actorId: model.scope.userId,
          transaction,
          createdAt: model.now,
        }),
      );
    }
  }
  refs.push(
    transaction.partyId,
    ...transaction.lines.map((row) => row.itemId),
    ...transaction.payments.flatMap((row) => (row.bankAccountId ? [row.bankAccountId] : [])),
    ...stock.map((row) => row.godownId),
  );
  // Match backend aggregate-overflow guards, including zero-valued posting facts.
  sumPaise([
    ...model.ledger
      .filter((row) => row.partyId === transaction.partyId)
      .map((row) => row.amountPaise),
    ...ledger.map((row) => row.amountPaise),
  ]);
  if (operation !== "transaction.allocate") {
    result = view(
      new LocalWorkspaceModel(
        { records: [...model.records.values(), ...records], commands: [], stock: [], ledger: [] },
        model.scope,
        model.now,
        model.newId,
      ),
      transaction.id,
    );
  }
  return { transaction, records, stock, ledger, result, refs };
}
function allocateNewPayment(
  model: LocalWorkspaceModel,
  payment: Document,
  request: ReturnType<typeof C.createTransactionPaymentSchema.parse>,
  ids: string[],
  records: C.LocalRecord[],
  refs: string[],
) {
  // Run the same allocation validator against a staged new payment; no persistence occurs here.
  if (!request.allocations.length) return;
  const staged = new LocalWorkspaceModel(
    {
      commands: [],
      stock: [],
      ledger: [],
      records: [...model.records.values(), model.record("transaction", payment.id, payment)],
    },
    model.scope,
    model.now,
    model.newId,
  );
  const planned = planFinancial(
    staged,
    "transaction.allocate",
    payment.id,
    {
      mutationId: request.mutationId,
      date: request.date,
      allocations: request.allocations,
      allocationIds: ids,
    },
    payment.deviceId!,
  );
  records.push(...planned.records);
  refs.push(...planned.refs);
  return planned.result;
}
export function planLocalFinancialCommand(
  model: LocalWorkspaceModel,
  command: C.LocalCommand,
): C.LocalSave {
  if (!C.isFinancialCommand(command.operation)) localInvalid("Choose a financial command.");
  const payload = C.financialCommandValidators[command.operation].parse(command.payload),
    issued = payload.issued;
  const { issued: _issued, ...request } = payload;
  const planned = planFinancial(
    model,
    command.operation,
    command.resourceId,
    request,
    issued.deviceId,
  );
  if (
    C.financialTransactionIdentity(planned.transaction) !==
    C.financialTransactionIdentity(issued.transaction)
  )
    localConflict(
      "Current facts differ from the issued document. Owner review must retain its original snapshot and number.",
    );
  const metadata = financialMetadata(model, planned.transaction);
  if (
    C.financialMetadataIdentity(metadata.business) !==
      C.financialMetadataIdentity(issued.business) ||
    C.financialMetadataIdentity(metadata.invoiceSettings) !==
      C.financialMetadataIdentity(issued.invoiceSettings) ||
    C.canonicalJson(metadata.bankAccounts.map(C.financialMetadataIdentity)) !==
      C.canonicalJson(issued.bankAccounts.map(C.financialMetadataIdentity))
  )
    localConflict("Issued business, bank or invoice settings changed.");
  return model.command(
    command.operation,
    command.resourceId,
    payload,
    [...planned.records, model.record("financial-issue", issued.id, issued)],
    planned.stock,
    planned.ledger,
    planned.result,
    planned.refs,
  );
}
export function previewLocalInvoice(
  model: LocalWorkspaceModel,
  input: unknown,
  deviceId: string,
): C.PreviewInvoiceResponse {
  const request = C.previewInvoiceSchema.parse(input),
    contact = model.party(request.partyId, true),
    business = model.get("business", model.scope.businessId, C.businessProfileSchema),
    settings = model.get("invoice-settings", model.scope.businessId, C.invoiceSettingsSchema);
  const flags = model.get(
    "item-settings",
    model.scope.businessId,
    C.itemSettingsResponseSchema.shape.itemSettings,
  ).values;
  const { resolved, priceSources } = resolveFinancialDraft({
    request,
    catalogue: request.lines.map((row) => model.item(row.itemId)),
    pricing: model.all("item-pricing", C.itemPricingSchema),
    flags,
    businessState: business.stateCode,
    partyState: contact.stateCode,
  });
  const value = prepare(model, resolved, deviceId),
    issues: C.PreviewInvoiceResponse["issues"] = [];
  if (!request.supplyType && (!business.stateCode || !contact.stateCode))
    issues.push({
      code: "supply_type_required",
      message: "Select supply type when a business or party state is missing.",
    });
  try {
    stockEffects(
      model,
      value,
      value.id,
      value.date,
      value.kind,
      transactionDirections[value.kind].stock,
      [],
    );
  } catch (error) {
    issues.push({
      code: "stock_conflict",
      message: error instanceof Error ? error.message : "Selected stock is unavailable.",
    });
  }
  const availability: C.PreviewInvoiceResponse["availability"] = [];
  for (const row of model.stock.filter((row) =>
    request.lines.some((line) => line.itemId === row.itemId),
  )) {
    let group = availability.find(
      (part) =>
        part.itemId === row.itemId &&
        part.godownId === row.godownId &&
        part.batchId === (row.batchId ?? null) &&
        part.serialId === (row.serialId ?? null),
    );
    if (!group) {
      group = {
        itemId: row.itemId,
        godownId: row.godownId,
        batchId: row.batchId ?? null,
        serialId: row.serialId ?? null,
        qtyMilli: 0,
        latestDate: null,
      };
      availability.push(group);
    }
    group.qtyMilli = sumPaise([group.qtyMilli, row.qtyMilli]);
    if (!group.latestDate || row.date > group.latestDate) group.latestDate = row.date;
  }
  const { mutationId: _, number: _n, ...resolvedInput } = resolved;
  const { createdAt: _at, createdByUserId: _by, deviceId: _d, number: _num, ...invoice } = value;
  return C.previewInvoiceResponseSchema.parse({
    input: { ...resolvedInput, shippingAddressId: value.shippingAddressId ?? null },
    invoice,
    party: {
      id: contact.id,
      version: contact.version,
      name: contact.name,
      address: contact.address,
      shipping: contact.shipping,
      balancePaise: model.balance(contact.id, request.date),
      creditLimitPaise: contact.creditLimitPaise,
      suggestedDueDate: invoiceDueDate(request.date, contact.creditPeriodDays),
    },
    settings: {
      version: settings.version,
      values: settings.values,
      terms: C.resolveInvoiceTerms(
        settings.values,
        request.kind === "sale" ? "sales-invoice" : "purchase-invoice",
      ),
      bankAccountId: settings.bankAccountId,
      paymentQrBankAccountId: settings.paymentQrBankAccountId,
    },
    availability,
    priceSources,
    issues,
    canPost: issues.length === 0,
    warnings: [
      "Preview does not reserve stock or a document number. Posting revalidates local and server facts.",
    ],
  });
}
