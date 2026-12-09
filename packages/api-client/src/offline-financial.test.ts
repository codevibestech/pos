import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as C from "@pos/contracts";
import { LocalWorkspaceModel } from "./workspace-local-model.ts";
import {
  buildFinancialCommand,
  planLocalFinancialCommand,
  previewLocalInvoice,
} from "./workspace-local-posting.ts";
import { localChangeResources, previewLocalResolution } from "./workspace-conflicts.ts";
import { localFinancialDocument, localFinancialOutput } from "./workspace-local-financials.ts";
import { renderFinancialOutput } from "./financial-output.ts";
import { invoiceRevisionFields } from "./invoice-revision.ts";
import { financialTestFixture } from "./testing/financial-fixture.ts";
const fixture = () => financialTestFixture(randomUUID);

const device = { deviceId: randomUUID(), counterCode: "F1" };
function issue(f: ReturnType<typeof fixture>, intent: unknown, serial = 1) {
  const model = new LocalWorkspaceModel(f.data, f.scope, f.now, randomUUID);
  const command = buildFinancialCommand(
    model,
    C.financialIntentSchema.parse(intent),
    device,
    `INV/F1/2627/${String(serial).padStart(4, "0")}`,
  );
  const save = planLocalFinancialCommand(model, command);
  f.data.commands.push({ save, status: "pending", reconciled: false });
  return save;
}
function sale(f: ReturnType<typeof fixture>, itemId: string, qtyMilli = 1000) {
  return {
    operation: "invoice.issue",
    input: {
      id: randomUUID(),
      mutationId: randomUUID(),
      kind: "sale",
      partyId: f.partyId,
      date: "2026-12-08",
      lines: [{ id: randomUUID(), itemId, qtyMilli }],
    },
  };
}

test("offline invoice, partial return, payment allocation and reversals produce exact snapshots and balances", () => {
  const f = fixture(),
    itemId = f.item({ salePricePaise: 10001 });
  f.run("inventory", "openingStock", [
    { mutationId: randomUUID(), itemId, godownId: "main", date: "2026-12-08", qtyMilli: 5000 },
  ]);
  const draft = sale(f, itemId, 2000),
    preview = previewLocalInvoice(
      new LocalWorkspaceModel(f.data, f.scope, f.now, randomUUID),
      C.previewInvoiceSchema.parse(
        Object.fromEntries(Object.entries(draft.input).filter(([key]) => key !== "mutationId")),
      ),
      device.deviceId,
    );
  assert.equal(preview.canPost, true);
  const invoice = issue(f, draft),
    doc = C.transactionResponseSchema.parse(invoice.result).transaction;
  assert.equal(doc.totals.totalPaise, 20002);
  assert.equal(invoice.stock[0]!.qtyMilli, -2000);
  const returned = issue(
    f,
    {
      operation: "return.issue",
      input: {
        id: randomUUID(),
        mutationId: randomUUID(),
        sourceId: doc.id,
        date: doc.date,
        lines: [{ id: randomUUID(), sourceLineId: doc.lines[0]!.id, qtyMilli: 1000 }],
      },
    },
    2,
  );
  assert.equal(
    C.transactionResponseSchema.parse(returned.result).transaction.totals.totalPaise,
    10001,
  );
  const paid = issue(
    f,
    {
      operation: "payment.issue",
      input: {
        id: randomUUID(),
        mutationId: randomUUID(),
        partyId: f.partyId,
        kind: "payment-in",
        date: doc.date,
        payments: [{ mode: "cash", amountPaise: 5000 }],
        allocations: [{ transactionId: doc.id, amountPaise: 5000 }],
      },
    },
    3,
  );
  assert.equal(paid.records.filter((row) => row.entity === "payment-allocation").length, 1);
  const current = C.transactionResponseSchema.parse(f.run("financials", "transaction", [doc.id]));
  assert.equal(current.remainingPaise, 5001);
  assert.throws(
    () =>
      issue(f, {
        operation: "transaction.cancel",
        transactionId: doc.id,
        input: { id: randomUUID(), mutationId: randomUUID(), date: doc.date, reason: "review" },
      }),
    /Cancel linked/,
  );
  const payment = C.transactionResponseSchema.parse(paid.result).transaction;
  issue(f, {
    operation: "transaction.cancel",
    transactionId: payment.id,
    input: { id: randomUUID(), mutationId: randomUUID(), date: doc.date, reason: "cancel payment" },
  });
  const ret = C.transactionResponseSchema.parse(returned.result).transaction;
  issue(f, {
    operation: "transaction.cancel",
    transactionId: ret.id,
    input: { id: randomUUID(), mutationId: randomUUID(), date: doc.date, reason: "cancel return" },
  });
  issue(f, {
    operation: "transaction.cancel",
    transactionId: doc.id,
    input: { id: randomUUID(), mutationId: randomUUID(), date: doc.date, reason: "cancel invoice" },
  });
  const model = new LocalWorkspaceModel(f.data, f.scope, f.now, randomUUID);
  assert.equal(model.balance(f.partyId, doc.date), 0);
  assert.equal(model.stockBalance(model.stockRows(itemId)).totalQtyMilli, 5000);
});

test("shared financial preview rejects unavailable stock and uses catalogue prices, credit and explicit supply type", () => {
  const f = fixture(),
    id = f.item();
  const draft = sale(f, id);
  assert.throws(() => f.run("financials", "issue", [draft]), /operation is unavailable/);
  assert.equal(
    previewLocalInvoice(
      new LocalWorkspaceModel(f.data, f.scope, f.now, randomUUID),
      C.previewInvoiceSchema.parse(
        Object.fromEntries(Object.entries(draft.input).filter(([key]) => key !== "mutationId")),
      ),
      device.deviceId,
    ).canPost,
    false,
  );
  assert.throws(() => issue(f, draft), /Insufficient stock/);
  const service = f.item({ type: "service", salePricePaise: 12345 });
  const saved = issue(f, sale(f, service));
  assert.equal(saved.stock.length, 0);
  const party = f.data.commands.find((row) => row.save.command.operation === "party.create")!.save
    .records[0]!;
  const value = C.partySchema.parse(party.value);
  value.creditLimitPaise = 12345;
  party.value = value;
  assert.throws(() => issue(f, sale(f, service), 2), /credit limit/);
});

test("financial echo reconciliation suppresses duplicate effects before a lost receipt is recovered", () => {
  const f = fixture(),
    id = f.item({ type: "service" }),
    saved = issue(f, sale(f, id));
  const before = new LocalWorkspaceModel(f.data, f.scope, f.now, randomUUID).balance(
    f.partyId,
    "2026-12-08",
  );
  f.data.records.push(...saved.records);
  f.data.ledger.push(...saved.ledger.map((row) => ({ ...row, id: randomUUID() })));
  assert.equal(
    new LocalWorkspaceModel(f.data, f.scope, f.now, randomUUID).balance(f.partyId, "2026-12-08"),
    before,
  );
});

test("owner recovery retains exact issued snapshots and prohibits financial edits, ID remapping and rebase", () => {
  const f = fixture(),
    id = f.item({ type: "service" }),
    saved = issue(f, sale(f, id));
  const row = f.data.commands.at(-1)!;
  row.status = "conflict";
  const options = {
    data: f.data,
    scope: f.scope,
    rootId: saved.command.mutationId,
    action: "replace" as const,
    newRecords: false,
    now: f.now,
    newId: randomUUID,
  };
  assert.throws(
    () => previewLocalResolution({ ...options, newRecords: true }),
    /original resource IDs/,
  );
  assert.throws(
    () =>
      previewLocalResolution({
        ...options,
        payload: { ...saved.command.payload, note: "changed" },
      }),
    /cannot be edited/,
  );
  const replacement = previewLocalResolution(options).replacements[0]!;
  assert.deepEqual(
    (replacement.command.payload as { issued: unknown }).issued,
    (saved.command.payload as { issued: unknown }).issued,
  );
  assert.notEqual(replacement.command.mutationId, saved.command.mutationId);
  const discarded = previewLocalResolution({ ...options, action: "discard" });
  assert.equal(discarded.replacements.length, 0);
});

test("offline serial issuance preserves exact identities and partial return entitlement", () => {
  const f = fixture(),
    serialIds = [randomUUID(), randomUUID()],
    itemId = f.item({
      tracking: {
        mode: "serial",
        serials: serialIds.map((id, index) => ({
          id,
          number: `SYN-${index}`,
          openingGodownId: "main",
        })),
      },
    });
  f.run("inventory", "postSerialOpening", [
    { mutationId: randomUUID(), itemId, serialIds, date: "2026-12-08" },
  ]);
  const draft = sale(f, itemId, 2000);
  Object.assign(draft.input.lines[0]!, {
    serialSelections: serialIds.map((serialId) => ({ serialId, godownId: "main" })),
  });
  const saved = issue(f, draft),
    doc = C.transactionResponseSchema.parse(saved.result).transaction;
  assert.deepEqual(
    doc.lines[0]!.serialNumbersSnapshot?.map((row) => row.serialId),
    serialIds,
  );
  assert.throws(() => issue(f, draft, 2), /unavailable/);
  const originalLine = doc.lines[0]!;
  const returned = issue(
    f,
    {
      operation: "return.issue",
      input: {
        id: randomUUID(),
        mutationId: randomUUID(),
        sourceId: doc.id,
        date: doc.date,
        lines: [
          {
            id: randomUUID(),
            sourceLineId: originalLine.id,
            qtyMilli: 1000,
            serialSelections: [{ serialId: serialIds[0], godownId: "main" }],
          },
        ],
      },
    },
    2,
  );
  assert.equal(returned.stock[0]!.serialId, serialIds[0]);
  assert.throws(
    () =>
      issue(
        f,
        {
          operation: "return.issue",
          input: {
            id: randomUUID(),
            mutationId: randomUUID(),
            sourceId: doc.id,
            date: doc.date,
            lines: [
              {
                id: randomUUID(),
                sourceLineId: originalLine.id,
                qtyMilli: 1000,
                serialSelections: [{ serialId: serialIds[0], godownId: "main" }],
              },
            ],
          },
        },
        3,
      ),
    /remaining original serials/,
  );
});
test("offline batch and alternative-unit revisions reverse old stock before applying replacements", () => {
  const f = fixture(),
    batchId = randomUUID(),
    itemId = f.item({
      alternativeUnit: { unit: "BOX", primaryQtyMilli: 2000 },
      tracking: { mode: "batch", batches: [] },
    });
  f.run("inventory", "mutateBatch", [
    {
      mutationId: randomUUID(),
      action: "save",
      itemId,
      baseVersion: 1,
      batch: {
        id: batchId,
        number: "SYN-LOT",
        openingDate: "2026-12-08",
        openingAllocations: [{ godownId: "main", qtyMilli: 6000 }],
      },
    },
  ]);
  const draft = sale(f, itemId);
  Object.assign(draft.input.lines[0]!, {
    sellingUnit: "BOX",
    stockAllocations: [{ godownId: "main", batchId, qtyMilli: 2000 }],
  });
  const saved = issue(f, draft),
    doc = C.transactionResponseSchema.parse(saved.result).transaction,
    line = doc.lines[0]!;
  assert.equal(line.stockQtyMilli, 2000);
  assert.equal(saved.stock[0]!.qtyMilli, -2000);
  const revision = issue(f, {
    operation: "invoice.revise",
    transactionId: doc.id,
    input: {
      id: randomUUID(),
      mutationId: randomUUID(),
      baseVersion: 1,
      effectiveDate: doc.date,
      reason: "Synthetic quantity correction",
      invoice: {
        supplyType: "intra",
        lines: [
          {
            id: line.id,
            itemId,
            qtyMilli: 1500,
            ratePaise: line.ratePaise,
            gstRateBp: line.gstRateBp,
            sellingUnit: "BOX",
            stockAllocations: [{ godownId: "main", batchId, qtyMilli: 3000 }],
          },
        ],
      },
    },
  });
  assert.deepEqual(
    revision.stock.map((row) => row.qtyMilli),
    [2000, -3000],
  );
  assert.equal(C.transactionResponseSchema.parse(revision.result).transaction.number, doc.number);
  const model = new LocalWorkspaceModel(f.data, f.scope, f.now, randomUUID);
  assert.equal(model.stockBalance(model.stockRows(itemId)).totalQtyMilli, 3000);
});

test("local document history, linked facts and selected issued output retain original versions and escaped metadata", () => {
  const f = fixture(),
    itemId = f.item({ type: "service", salePricePaise: 10000 }),
    first = issue(f, sale(f, itemId));
  const original = C.transactionResponseSchema.parse(first.result).transaction;
  const fields = invoiceRevisionFields(original);
  fields.lines[0]!.ratePaise = 20000;
  const revision = issue(f, {
    operation: "invoice.revise",
    transactionId: original.id,
    input: {
      id: randomUUID(),
      mutationId: randomUUID(),
      baseVersion: 1,
      effectiveDate: original.date,
      reason: "Reviewed correction",
      invoice: fields,
    },
  });
  const model = new LocalWorkspaceModel(f.data, f.scope, f.now, randomUUID),
    document = localFinancialDocument(model, original.id);
  assert.equal(document.invoice.transaction.version, 2);
  assert.equal(document.history.revisions.length, 2);
  assert.equal(document.history.revisions[1]!.transaction.totals.totalPaise, 10000);
  const output = localFinancialOutput(
    document,
    (first.command.payload as { issued: C.FinancialIssue }).issued.id,
  );
  assert.equal(output.transaction.version, 1);
  assert.equal(output.transaction.totals.totalPaise, 10000);
  assert.match(output.state, /Pending/);
  output.transaction.note = "<script>alert(1)</script>";
  const html = renderFinancialOutput(output);
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("https://"));
  const revised = localFinancialOutput(document);
  assert.equal(revised.transaction.version, 2);
  assert.equal(
    revised.issued!.id,
    (revision.command.payload as { issued: C.FinancialIssue }).issued.id,
  );
});
test("revision draft fields preserve tax, charge, round-off, shipping and allocation source values", () => {
  const f = fixture(),
    itemId = f.item({ type: "service", salePricePaise: 10001 }),
    draft = sale(f, itemId);
  Object.assign(draft.input, {
    roundOff: false,
    manualRoundOffPaise: -1,
    invoiceDiscount: { type: "percentage", timing: "after-tax", rateBp: 100 },
    additionalCharges: [{ id: randomUUID(), name: "Delivery", amountPaise: 100, gstRateBp: 1800 }],
  });
  const saved = issue(f, draft),
    original = C.transactionResponseSchema.parse(saved.result).transaction,
    fields = invoiceRevisionFields(original);
  assert.deepEqual(fields.invoiceDiscount, original.pricing!.invoiceDiscount);
  assert.equal(fields.additionalCharges![0]!.amountPaise, 100);
  assert.equal(fields.manualRoundOffPaise, -1);
  assert.equal(fields.lines[0]!.ratePaise, 10001);
  assert.equal(fields.shippingAddressId, original.shippingAddressId ?? null);
});

test("local change resources mark the invoice changed by returns, payments and cancellations", () => {
  const f = fixture(),
    itemId = f.item({ salePricePaise: 10000 });
  f.run("inventory", "openingStock", [
    { mutationId: randomUUID(), itemId, godownId: "main", date: "2026-12-08", qtyMilli: 5000 },
  ]);
  const invoice = issue(f, sale(f, itemId, 2000)),
    doc = C.transactionResponseSchema.parse(invoice.result).transaction;
  const marks = (save: C.LocalSave) =>
    localChangeResources(save).some(
      (row) => row.entity === "transaction" && row.recordId === doc.id,
    );
  assert.ok(marks(invoice));
  const returned = issue(
    f,
    {
      operation: "return.issue",
      input: {
        id: randomUUID(),
        mutationId: randomUUID(),
        sourceId: doc.id,
        date: doc.date,
        lines: [{ id: randomUUID(), sourceLineId: doc.lines[0]!.id, qtyMilli: 1000 }],
      },
    },
    2,
  );
  assert.ok(marks(returned));
  const paid = issue(
    f,
    {
      operation: "payment.issue",
      input: {
        id: randomUUID(),
        mutationId: randomUUID(),
        partyId: f.partyId,
        kind: "payment-in",
        date: doc.date,
        payments: [{ mode: "cash", amountPaise: 1000 }],
        allocations: [{ transactionId: doc.id, amountPaise: 1000 }],
      },
    },
    3,
  );
  assert.ok(marks(paid));
  const payment = C.transactionResponseSchema.parse(paid.result).transaction;
  const cancelPayment = issue(f, {
    operation: "transaction.cancel",
    transactionId: payment.id,
    input: { id: randomUUID(), mutationId: randomUUID(), date: doc.date, reason: "cancel payment" },
  });
  // Cancelling the payment marks the payment, not the invoice it was allocated to.
  assert.equal(marks(cancelPayment), false);
  assert.ok(
    localChangeResources(cancelPayment).some(
      (row) => row.entity === "transaction" && row.recordId === payment.id,
    ),
  );
  const resources = localChangeResources(invoice);
  assert.equal(
    new Set(resources.map((row) => row.entity + ":" + row.recordId)).size,
    resources.length,
  );
  assert.ok(resources.some((row) => row.entity === "party" && row.recordId === f.partyId));
  assert.ok(resources.some((row) => row.entity === "item" && row.recordId === itemId));
});
