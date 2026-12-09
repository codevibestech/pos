import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as C from "@pos/contracts";
import { executeLocalWorkspace } from "./workspace-local.ts";

function fixture() {
  const scope = { userId: randomUUID(), businessId: randomUUID() };
  const data: C.LocalWorkspaceData = { records: [], stock: [], ledger: [], commands: [] };
  const now = "2026-12-08T10:00:00.000Z";
  const add = (entity: C.LocalRecord["entity"], id: string, value: unknown, version = 0) =>
    data.records.push(C.localRecordSchema.parse({ entity, recordId: id, value, version }));
  add(
    "godown",
    "main",
    { id: "main", name: "Main Godown", address: null, version: 1, archived: false },
    1,
  );
  add("item-settings", scope.businessId, {
    businessId: scope.businessId,
    version: 0,
    updatedAt: null,
    updatedByUserId: null,
    values: C.defaultItemSettingsValues(),
  });
  add("business-catalogs", scope.businessId, C.businessCatalogs, C.businessCatalogs.version);
  add(
    "business",
    scope.businessId,
    {
      id: scope.businessId,
      name: "Synthetic business",
      phone: null,
      email: null,
      billingAddress: null,
      stateCode: 29,
      pincode: null,
      city: null,
      gstRegistered: false,
      gstin: null,
      panNumber: null,
      businessTypes: [],
      industryType: null,
      registrationType: null,
      customFields: [],
      version: 1,
      updatedAt: now,
      updatedByUserId: null,
    },
    1,
  );
  const run = (
    area: "parties" | "inventory" | "business" | "financials",
    operation: string,
    args: unknown[] = [],
  ) =>
    executeLocalWorkspace({
      area,
      operation,
      args,
      scope,
      now,
      newId: randomUUID,
      read: () => data,
      commit: (save) => {
        data.commands.push({ save, status: "pending", reconciled: false });
      },
    });
  const item = (extra: Record<string, unknown> = {}) => {
    const id = randomUUID();
    run("inventory", "createItem", [{ id, name: "Rice", salePricePaise: 101, ...extra }]);
    return id;
  };
  return { scope, data, run, add, item, now };
}

test('editing archived Godowns and categories preserves archive state until explicitly restored', () => {
  for (const entity of ['godown', 'item-category'] as const) {
    const f = fixture(); const id = randomUUID();
    f.add(entity, id, { id, name: 'Archived original', version: 1, archived: true, ...(entity === 'godown' ? { address: 'Kept address' } : {}) }, 1);
    const operation = entity === 'godown' ? 'patchGodown' : 'updateCategory';
    const schema = entity === 'godown' ? C.godownResponseSchema : C.itemCategoryResponseSchema;
    const renamed = schema.parse(f.run('inventory', operation, [id, { mutationId: randomUUID(), baseVersion: 1, name: 'Renamed' }]));
    const value = 'godown' in renamed ? renamed.godown : renamed.category;
    assert.equal(value.archived, true);
    assert.equal('archived' in f.data.commands.at(-1)!.save.command.payload, false);
    const restored = schema.parse(f.run('inventory', operation, [id, { mutationId: randomUUID(), baseVersion: 2, archived: false }]));
    assert.equal(('godown' in restored ? restored.godown : restored.category).archived, false);
  }
});

test("local party lifecycle preserves private metadata, definition IDs, shipping and exact restart-safe retry", () => {
  const f = fixture();
  const categoryId = randomUUID(),
    fieldId = randomUUID(),
    partyId = randomUUID(),
    addressId = randomUUID();
  f.run("parties", "createCategory", [
    { id: categoryId, mutationId: randomUUID(), name: "Retail" },
  ]);
  f.run("parties", "createField", [{ id: fieldId, mutationId: randomUUID(), name: "Tag" }]);
  const request = {
    id: partyId,
    mutationId: randomUUID(),
    name: "Synthetic buyer",
    categoryId,
    customValues: [{ fieldId, value: "one" }],
    shipping: {
      addresses: [
        {
          id: addressId,
          name: "Office",
          address: "Synthetic address",
          city: null,
          stateCode: null,
          pincode: null,
        },
      ],
      defaultAddressId: addressId,
    },
  };
  const created = C.partyResponseSchema.parse(f.run("parties", "create", [request])).party;
  assert.equal(created.version, 1);
  assert.equal(f.data.commands.at(-1)!.save.command.dependsOn.length, 2);
  assert.deepEqual(f.run("parties", "create", [request]), { party: created });
  assert.equal(f.data.commands.length, 3);
  assert.throws(() => f.run("parties", "create", [{ ...request, name: "Changed" }]), /bound/);
  f.run("parties", "patch", [
    partyId,
    { mutationId: randomUUID(), baseVersion: 1, changes: { name: "Renamed" } },
  ]);
  const bank = {
    mutationId: randomUUID(),
    baseVersion: 2,
    details: {
      accountNumber: "1234567890",
      confirmAccountNumber: "1234567890",
      ifsc: null,
      accountHolderName: null,
      bankName: null,
      branchName: null,
      upiId: null,
    },
  };
  C.partyBankMutationResponseSchema.parse(f.run("parties", "setBankDetails", [partyId, bank]));
  const profile = C.partyResponseSchema.parse(f.run("parties", "get", [partyId])).party;
  assert.equal(profile.version, 3);
  assert.equal(profile.customValues[0]!.fieldId, fieldId);
  assert.equal(
    C.partyBankDetailsResponseSchema.parse(f.run("parties", "bankDetails", [partyId])).details
      ?.accountNumber,
    "1234567890",
  );
  f.run("parties", "archive", [partyId, { mutationId: randomUUID(), baseVersion: 3 }]);
  assert.equal(C.partiesResponseSchema.parse(f.run("parties", "list", [{}])).totalCount, 0);
  f.run("parties", "restore", [partyId, { mutationId: randomUUID(), baseVersion: 4 }]);
  assert.equal(
    C.partyDefinitionsResponseSchema.parse(f.run("parties", "listCategories", [{}])).definitions[0]!
      .partyCount,
    1,
  );
});

test("party opening balances count once, support as-of filters and retain accounting lifecycle restrictions", () => {
  const f = fixture();
  const partyId = randomUUID();
  f.run("parties", "create", [
    {
      id: partyId,
      mutationId: randomUUID(),
      name: "Buyer",
      openingEntry: { id: randomUUID(), amountPaise: 10001, asOfDate: "2026-12-01" },
    },
  ]);
  assert.equal(
    C.partyBalanceResponseSchema.parse(
      f.run("parties", "balance", [partyId, { asOfDate: "2026-11-30" }]),
    ).balancePaise,
    0,
  );
  assert.equal(
    C.partySummaryResponseSchema.parse(f.run("parties", "summary", [{}])).toCollectPaise,
    10001,
  );
  assert.throws(
    () =>
      f.run("parties", "createOpeningEntry", [
        partyId,
        {
          mutationId: randomUUID(),
          baseVersion: 1,
          openingEntry: { id: randomUUID(), amountPaise: 100, asOfDate: "2026-12-01" },
        },
      ]),
    /accounting history/,
  );
  assert.throws(
    () => f.run("parties", "archive", [partyId, { mutationId: randomUUID(), baseVersion: 1 }]),
    /accounting history/,
  );
  const entry = f.data.commands[0]!.save.ledger[0]!;
  f.data.ledger.push(entry);
  assert.equal(
    C.partySummaryResponseSchema.parse(f.run("parties", "summary", [{}])).toCollectPaise,
    10001,
  );
  assert.equal(
    C.partiesResponseSchema.parse(
      f.run("parties", "list", [
        { search: "buyer", includeBalance: "true", balanceDirection: "collect", perPage: 1 },
      ]),
    ).parties[0]!.balancePaise,
    10001,
  );
});

test("local inventory supports stable categories, settings, exact stock and atomic transfer pairs", () => {
  const f = fixture();
  const category = C.itemCategoryResponseSchema.parse(
    f.run("inventory", "createCategory", [{ mutationId: randomUUID(), name: "Food" }]),
  ).category;
  const id = f.item({ categoryId: category.id, sku: "SYN-1", lowStockAtMilli: 2000 });
  const godownRequest = { mutationId: randomUUID(), name: "Warehouse" };
  const location = C.godownResponseSchema.parse(
    f.run("inventory", "createGodown", [godownRequest]),
  ).godown;
  assert.deepEqual(f.run("inventory", "createGodown", [godownRequest]), { godown: location });
  const opening = {
    mutationId: randomUUID(),
    itemId: id,
    godownId: "main",
    qtyMilli: 3000,
    date: "2026-12-01",
  };
  f.run("inventory", "openingStock", [opening]);
  f.run("inventory", "openingStock", [opening]);
  f.run("inventory", "transfer", [
    {
      mutationId: randomUUID(),
      fromGodownId: "main",
      toGodownId: location.id,
      date: "2026-12-02",
      lines: [{ itemId: id, qtyMilli: 1250 }],
    },
  ]);
  assert.equal(f.data.commands.at(-1)!.save.stock.length, 2);
  const stock = C.stockBalanceResponseSchema.parse(
    f.run("inventory", "balances", [{ itemId: id }]),
  );
  assert.equal(stock.totalQtyMilli, 3000);
  assert.equal(stock.balances.find((row) => row.godownId === location.id)?.qtyMilli, 1250);
  assert.throws(
    () => f.run("inventory", "openingStock", [{ ...opening, mutationId: randomUUID() }]),
    /movement history/,
  );
  assert.throws(
    () => f.run("inventory", "removeItem", [id, { mutationId: randomUUID(), baseVersion: 1 }]),
    /every godown/,
  );
  assert.throws(
    () =>
      f.run("inventory", "patchGodown", [
        location.id,
        { mutationId: randomUUID(), baseVersion: 1, archived: true },
      ]),
    /all stock/,
  );
  const page = C.inventorySearchResponseSchema.parse(
    f.run("inventory", "searchItems", [{ search: "syn-1", includeSummary: "true", perPage: 1 }]),
  );
  assert.equal(page.items[0]!.stockQtyMilli, 3000);
  assert.equal(page.summary!.categoryCounts[0]!.itemCount, 1);
  C.stockHistoryResponseSchema.parse(f.run("inventory", "history", [{ itemId: id, limit: 1 }]));
  f.run("inventory", "saveItemSettings", [
    { mutationId: randomUUID(), baseVersion: 0, changes: { mrpEnabled: true } },
  ]);
  assert.equal(
    C.itemSettingsResponseSchema.parse(f.run("inventory", "itemSettings")).itemSettings.version,
    1,
  );
  assert.equal(
    C.itemActivityResponseSchema.parse(f.run("inventory", "itemActivity", [id])).hasStockActivity,
    true,
  );
  assert.throws(
    () =>
      f.run("inventory", "updateItem", [
        id,
        { mutationId: randomUUID(), baseVersion: 1, unit: "KG" },
      ]),
    /history/,
  );
});

test("batch setup, transfers and conversion preserve quantities and reject invalid availability/dates", () => {
  const f = fixture();
  const batchId = randomUUID(),
    id = randomUUID();
  const batch = {
    id: batchId,
    number: "LOT-1",
    openingDate: "2026-12-01",
    openingAllocations: [{ godownId: "main", qtyMilli: 2000 }],
  };
  const setup = { mutationId: randomUUID(), action: "save", itemId: id, baseVersion: 1, batch };
  f.run("inventory", "createItem", [
    { id, name: "Batch rice", tracking: { mode: "batch", batches: [] } },
    setup,
  ]);
  const batches = C.itemBatchListResponseSchema.parse(
    f.run("inventory", "listBatches", [{ itemId: id }]),
  );
  assert.equal(batches.itemVersion, 2);
  assert.equal(batches.batches[0]!.totalQtyMilli, 2000);
  const location = C.godownResponseSchema.parse(
    f.run("inventory", "createGodown", [{ mutationId: randomUUID(), name: "Second" }]),
  ).godown;
  f.run("inventory", "transferBatch", [
    {
      mutationId: randomUUID(),
      action: "transfer",
      itemId: id,
      batchId,
      fromGodownId: "main",
      toGodownId: location.id,
      qtyMilli: 1000,
      date: "2026-12-02",
    },
  ]);
  assert.throws(
    () =>
      f.run("inventory", "transferBatch", [
        {
          mutationId: randomUUID(),
          action: "transfer",
          itemId: id,
          batchId,
          fromGodownId: "main",
          toGodownId: location.id,
          qtyMilli: 2000,
          date: "2026-12-02",
        },
      ]),
    /Insufficient/,
  );
  const plain = f.item();
  f.run("inventory", "openingStock", [
    {
      mutationId: randomUUID(),
      itemId: plain,
      godownId: "main",
      qtyMilli: 5000,
      date: "2026-12-01",
    },
  ]);
  f.run("inventory", "convertToBatch", [
    {
      mutationId: randomUUID(),
      action: "convert",
      itemId: plain,
      baseVersion: 1,
      date: "2026-12-03",
      batch: { id: randomUUID(), number: "Converted" },
    },
  ]);
  assert.equal(
    C.stockBalanceResponseSchema.parse(f.run("inventory", "balances", [{ itemId: plain }]))
      .totalQtyMilli,
    5000,
  );
});

test("serial opening and pricing have durable identities, version chains and valid statuses", () => {
  const f = fixture();
  const serialId = randomUUID();
  const id = f.item({
    tracking: {
      mode: "serial",
      serials: [{ id: serialId, number: "SYN-IMEI", openingGodownId: "main" }],
    },
  });
  assert.equal(
    C.itemSerialListResponseSchema.parse(f.run("inventory", "listSerials", [{ itemId: id }]))
      .serials[0]!.status,
    "unposted",
  );
  f.run("inventory", "postSerialOpening", [
    { mutationId: randomUUID(), itemId: id, serialIds: [serialId], date: "2026-12-01" },
  ]);
  assert.equal(
    C.itemSerialListResponseSchema.parse(f.run("inventory", "listSerials", [{ itemId: id }]))
      .serials[0]!.status,
    "available",
  );
  assert.throws(
    () =>
      f.run("inventory", "postSerialOpening", [
        { mutationId: randomUUID(), itemId: id, serialIds: [serialId], date: "2026-12-01" },
      ]),
    /already posted/,
  );
  const plain = f.item();
  f.run("inventory", "patchItemPricing", [
    plain,
    {
      mutationId: randomUUID(),
      baseVersion: 0,
      wholesale: { pricePaise: 101, minQtyMilli: 2000, priceIncludesTax: false },
    },
  ]);
  assert.equal(
    C.itemPricingResponseSchema.parse(f.run("inventory", "itemPricing", [plain])).pricing.version,
    1,
  );
  const partyId = randomUUID();
  f.run("parties", "create", [{ id: partyId, mutationId: randomUUID(), name: "Price buyer" }]);
  f.run("inventory", "putItemPartyPrice", [
    plain,
    partyId,
    { mutationId: randomUUID(), baseVersion: 1, pricePaise: 99, priceIncludesTax: true },
  ]);
  f.run("inventory", "deleteItemPartyPrice", [
    plain,
    partyId,
    { mutationId: randomUUID(), baseVersion: 2 },
  ]);
  assert.equal(
    C.itemPricingResponseSchema.parse(f.run("inventory", "itemPricing", [plain])).pricing
      .partyPrices.length,
    0,
  );
});

test("business profile partial saves and catalogues work through the same local command path", () => {
  const f = fixture();
  const request = {
    mutationId: randomUUID(),
    baseVersion: 1,
    changes: { name: "Local renamed business" },
  };
  const changed = C.businessProfileResponseSchema.parse(
    f.run("business", "saveBusinessProfile", [f.scope.businessId, request]),
  );
  assert.equal(changed.business.version, 2);
  assert.deepEqual(
    f.run("business", "saveBusinessProfile", [f.scope.businessId, request]),
    changed,
  );
  C.businessCatalogsResponseSchema.parse(f.run("business", "businessCatalogs"));
  assert.throws(() => f.run("business", "businessProfile", [randomUUID()]), /Select this business/);
  assert.throws(
    () =>
      f.run("business", "saveBusinessProfile", [
        f.scope.businessId,
        { mutationId: randomUUID(), baseVersion: 2, changes: { gstRegistered: true } },
      ]),
    /requires GSTIN/,
  );
});

test("server stock echoes before receipt lookup never double count pending local quantities", () => {
  const f = fixture();
  const id = f.item();
  f.run("inventory", "adjustStock", [
    { mutationId: randomUUID(), itemId: id, godownId: "main", qtyMilli: 1250, date: "2026-12-01" },
  ]);
  const local = f.data.commands.at(-1)!.save.stock[0]!;
  f.data.stock.push({ ...local, id: randomUUID() });
  assert.equal(
    C.stockBalanceResponseSchema.parse(f.run("inventory", "balances", [{ itemId: id }]))
      .totalQtyMilli,
    1250,
  );
});

test("legacy item retries recover the original intent while unrelated stock commands remain independent", () => {
  const f = fixture();
  const id = f.item();
  const input = { baseVersion: 1, name: "Renamed locally" };
  const first = f.run("inventory", "updateItem", [id, input]);
  f.data.commands = JSON.parse(JSON.stringify(f.data.commands));
  assert.deepEqual(f.run("inventory", "updateItem", [id, input]), first);
  assert.equal(f.data.commands.length, 2);
  f.data.commands[1]!.status = "conflict";
  const other = f.item();
  f.run("inventory", "adjustStock", [
    {
      mutationId: randomUUID(),
      itemId: other,
      godownId: "main",
      qtyMilli: 1000,
      date: "2026-12-01",
    },
  ]);
  assert.ok(
    !f.data.commands
      .at(-1)!
      .save.command.dependsOn.includes(f.data.commands[1]!.save.command.mutationId),
  );
  f.run("inventory", "updateItem", [id, { baseVersion: 2, name: "Dependent correction" }]);
  assert.ok(
    f.data.commands
      .at(-1)!
      .save.command.dependsOn.includes(f.data.commands[1]!.save.command.mutationId),
  );
});

test("legacy invoice identities lock item units and types, including zero-stock service invoices", () => {
  const f = fixture();
  const id = f.item({ type: "service" });
  const invoiceId = randomUUID();
  f.add(
    "legacy-invoice",
    invoiceId,
    {
      id: invoiceId,
      partyId: null,
      number: "LEGACY-SYNTHETIC",
      reversesId: null,
      issuedAt: null,
      createdAt: f.now,
      itemIds: [id],
    },
    1,
  );
  assert.equal(
    C.itemActivityResponseSchema.parse(f.run("inventory", "itemActivity", [id])).hasInvoiceActivity,
    true,
  );
  assert.throws(
    () =>
      f.run("inventory", "updateItem", [
        id,
        { mutationId: randomUUID(), baseVersion: 1, unit: "DAY" },
      ]),
    /Invoice history/,
  );
});

test("dated overdue cards apply invoice revisions, both return directions and cancelled allocations", () => {
  const f = fixture(),
    partyId = randomUUID();
  f.run("parties", "create", [
    { id: partyId, mutationId: randomUUID(), name: "Dated financial fixture" },
  ]);
  const document = (
    id: string,
    kind: C.PostedTransaction["kind"],
    amount: number,
    date: string,
    sourceId: string | null = null,
  ) =>
    C.postedTransactionSchema.parse({
      id,
      version: 1,
      businessId: f.scope.businessId,
      createdByUserId: f.scope.userId,
      deviceId: null,
      kind,
      number: id,
      date,
      partyId,
      partyNameSnapshot: "Dated financial fixture",
      partyGstinSnapshot: null,
      partyAddressSnapshot: null,
      dueDate: "2026-12-02",
      supplyType: null,
      sourceId,
      note: "",
      lines: [],
      payments: [],
      totals: {
        taxablePaise: amount,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        cessPaise: 0,
        subTotalPaise: amount,
        roundOffPaise: 0,
        totalPaise: amount,
      },
      balanceEffectPaise: 0,
      createdAt: f.now,
    });
  const sale = document(randomUUID(), "sale", 10001, "2026-12-01");
  sale.payments = [{ amountPaise: 1001, mode: "cash", bankAccountId: null }];
  const purchase = document(randomUUID(), "purchase", 5001, "2026-12-01");
  purchase.payments = [{ amountPaise: 1, mode: "cash", bankAccountId: null }];
  const payment = document(randomUUID(), "payment-in", 4000, "2026-12-04");
  const returned = document(randomUUID(), "sales-return", 3000, "2026-12-03", sale.id);
  for (const row of [
    sale,
    purchase,
    payment,
    returned,
    document(randomUUID(), "purchase-return", 1001, "2026-12-03", purchase.id),
  ])
    f.add("transaction", row.id, row, 1);
  const revisionId = randomUUID();
  f.add(
    "transaction-revision",
    revisionId,
    {
      id: revisionId,
      transactionId: sale.id,
      version: 2,
      effectiveDate: "2026-12-02",
      reason: "Earlier correction",
      actorId: f.scope.userId,
      createdAt: f.now,
      transaction: { ...sale, version: 2, totals: { ...sale.totals, totalPaise: 20001 } },
    },
    2,
  );
  const allocationId = randomUUID();
  f.add(
    "payment-allocation",
    allocationId,
    {
      id: allocationId,
      paymentId: payment.id,
      transactionId: sale.id,
      amountPaise: 4000,
      date: "2026-12-04",
      createdAt: f.now,
    },
    1,
  );
  for (const [transactionId, date] of [
    [returned.id, "2026-12-05"],
    [payment.id, "2026-12-06"],
  ] as const) {
    const id = randomUUID();
    f.add(
      "transaction-cancellation",
      id,
      { id, transactionId, date, reason: "Synthetic cancel", createdAt: f.now },
      1,
    );
  }
  for (const [asOfDate, receivable, payable] of [
    ["2026-12-02", 0, 0],
    ["2026-12-03", 16000, 3999],
    ["2026-12-04", 12000, 3999],
    ["2026-12-05", 15000, 3999],
    ["2026-12-06", 19000, 3999],
  ] as const) {
    const summary = C.partySummaryResponseSchema.parse(f.run("parties", "summary", [{ asOfDate }]));
    assert.equal(summary.overdueReceivablePaise, receivable);
    assert.equal(summary.overduePayablePaise, payable);
    const receivables = C.outstandingResponseSchema.parse(f.run("financials","outstanding",[{asOfDate}]));
    const payables = C.outstandingResponseSchema.parse(f.run("financials","outstanding",[{asOfDate,direction:"payable"}]));
    assert.equal(receivables.summary.overduePaise,receivable);
    assert.equal(payables.summary.overduePaise,payable);
    const ageing=C.ageingResponseSchema.parse(f.run("financials","ageing",[{asOfDate}]));
    assert.equal(ageing.summary.totalOutstandingPaise,receivables.summary.totalOutstandingPaise);
    assert.equal(ageing.parties[0]?.totalOutstandingPaise,receivables.summary.totalOutstandingPaise);

  }
});


test("offline ledgers include local opening effects once and carry chronological balances across pages", () => {
  const f = fixture(), partyId=randomUUID();
  f.run("parties","create",[{id:partyId,mutationId:randomUUID(),name:"Ledger party",
    openingEntry:{id:randomUUID(),amountPaise:10001,asOfDate:"2026-12-01"}}]);
  for(const [date,amountPaise,kind] of [["2026-12-02",2000,"sale"],["2026-12-02",-1500,"payment-in"],["2026-12-03",-501,"payment-in"]] as const)
    f.data.ledger.push(C.localLedgerFactSchema.parse({id:randomUUID(),partyId,date,amountPaise,kind,
      referenceId:randomUUID(),note:null,createdAt:date+"T10:00:00Z",source:"ledger"}));
  const read=(query:unknown)=>C.partyLedgerResponseSchema.parse(f.run("financials","ledger",[partyId,query]));
  const full=read({}), second=read({startDate:"2026-12-02",endDate:"2026-12-03",page:2,perPage:2});
  assert.equal(full.totalCount,4);assert.equal(full.closingBalancePaise,10000);
  assert.equal(second.openingBalancePaise,10001);assert.equal(second.closingBalancePaise,10000);
  assert.equal(second.totalCount,3);assert.equal(second.entries.length,1);
  assert.equal(second.entries[0]!.runningBalancePaise,10000);
  f.data.ledger.push(f.data.commands[0]!.save.ledger[0]!);
  assert.equal(read({}).closingBalancePaise,10000);
  const before=JSON.stringify(f.data);
  assert.throws(()=>f.run("financials","ledger",[partyId,{startDate:"2026-12-20"}]),/Invalid ledger/);
  assert.throws(()=>f.run("financials","ledger",[randomUUID(),{}]),/unavailable/);
  assert.throws(()=>f.run("financials","invoice.post",[{}]),/unavailable/);
  assert.equal(JSON.stringify(f.data),before);
});
