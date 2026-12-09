import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as C from "@pos/contracts";
import { executeLocalWorkspace, planWorkspaceCommand } from "./workspace-local.ts";
import { LocalWorkspaceModel } from "./workspace-local-model.ts";
import { buildFinancialCommand, planLocalFinancialCommand } from "./workspace-local-posting.ts";
import { LOCAL_QUOTATION_ACTOR } from "./workspace-local-quotations.ts";
import { localChangeSummaries } from "./workspace-conflicts.ts";
import { financialTestFixture } from "./testing/financial-fixture.ts";

const device = { deviceId: randomUUID(), counterCode: "D1" };

function workspace() {
  const f = financialTestFixture(randomUUID);
  const itemId = f.item({ salePricePaise: 15000, hsn: "4820" });
  const quote = (operation: C.QuotationWorkspaceOperation, args: unknown[], withDevice = true) =>
    executeLocalWorkspace({
      area: "quotations", operation, args, scope: f.scope, now: f.now, newId: randomUUID,
      ...(withDevice ? { device } : {}),
      read: () => f.data,
      commit: (save) => { f.data.commands.push({ save, status: "pending", reconciled: false }); },
    });
  const draft = (date = "2026-12-08"): C.QuotationDocumentDraft => ({
    date, expiresOn: "", party: { id: f.partyId, name: "Synthetic buyer", phone: "", address: "", shippingAddress: "", creditDays: 0 },
    shippingAddress: "", supplyType: "intra",
    lines: [{ itemId, name: "Rice", unit: "PCS", description: "", hsn: "4820", batch: "", manufacturedOn: "", expiresOn: "",
      qtyMilli: 1000, ratePaise: 15000, gstRateBp: 0, cessRateBp: 0, rateIsInclusive: false, discount: { type: "amount", amountPaise: 0 } }],
    charges: [], discount: null, roundOff: false, manualRoundOffPaise: 0, notes: "", terms: "", preparedBy: "",
  });
  const create = (value = draft(), mutationId = randomUUID(), id = randomUUID()) =>
    C.quotationSchema.parse(quote("create", [{ id, mutationId, draft: value }]));
  return { f, itemId, quote, draft, create };
}

test("offline quotations take this device's next number, and an exact retry keeps it", () => {
  const w = workspace();
  const first = w.create();
  assert.deepEqual([first.number, first.deviceId, first.status, first.versions[0]!.actorName], ["QTN/D1/2627/0001", device.deviceId, "open", LOCAL_QUOTATION_ACTOR]);
  const mutationId = randomUUID(), id = randomUUID();
  const second = w.create(w.draft(), mutationId, id);
  assert.equal(second.number, "QTN/D1/2627/0002");
  // Retrying after a later quotation keeps the original number instead of conflicting.
  w.create();
  assert.equal(w.create(w.draft(), mutationId, id).number, "QTN/D1/2627/0002");
  assert.equal(w.create(w.draft("2027-04-01")).number, "QTN/D1/2728/0001");
  const command = w.f.data.commands.find((row) => row.save.command.resourceId === first.id)!.save.command;
  assert.deepEqual([command.operation, (command.payload as { number: string }).number], ["quotation.create", first.number]);
  assert.equal(localChangeSummaries(w.f.data).find((row) => row.resourceId === first.id)?.label, "QTN/D1/2627/0001 · Synthetic buyer");
  assert.throws(() => w.quote("create", [{ id: randomUUID(), mutationId: randomUUID(), number: "QTN/D1/2627/0050", draft: w.draft() }]), /issues quotation numbers itself/);
  assert.throws(() => w.quote("create", [{ id: randomUUID(), mutationId: randomUUID(), draft: w.draft() }], false), /Renew offline access/);
});

test("voided offline quotations never free their numbers", () => {
  const w = workspace();
  const first = w.create();
  // An owner-voided, unaccepted branch stays in local history with its number.
  w.f.data.commands[w.f.data.commands.length - 1] = { ...w.f.data.commands.at(-1)!, resolutionId: randomUUID() };
  assert.ok(!w.f.data.records.some((row) => row.recordId === first.id));
  assert.equal(w.create().number, "QTN/D1/2627/0002");
});

test("edits, cancellation and reads follow the shared rules", () => {
  const w = workspace();
  const quote = w.create();
  const edited = C.quotationSchema.parse(w.quote("update", [quote.id, { mutationId: randomUUID(), baseVersion: 1, draft: { ...w.draft(), notes: "Revised" } }]));
  assert.deepEqual([edited.version, edited.draft.notes, edited.versions.map((row) => row.action)], [2, "Revised", ["created", "updated"]]);
  assert.throws(() => w.quote("update", [quote.id, { mutationId: randomUUID(), baseVersion: 1, draft: w.draft() }]), /Current version is 2/);
  assert.throws(() => w.quote("update", [quote.id, { mutationId: randomUUID(), baseVersion: 2, draft: w.draft("2027-04-01") }]), /same financial year/);
  const update = w.f.data.commands.at(-1)!.save.command;
  assert.deepEqual(update.dependsOn, [w.f.data.commands.find((row) => row.save.command.resourceId === quote.id)!.save.command.mutationId]);
  const cancelled = C.quotationSchema.parse(w.quote("cancel", [quote.id, { mutationId: randomUUID(), baseVersion: 2 }]));
  assert.equal(cancelled.status, "cancelled");
  const open = w.create();
  const list = C.quotationListResponseSchema.parse(w.quote("list", [{ status: "open" }]));
  assert.deepEqual(list.quotations.map((row) => row.id), [open.id]);
  assert.ok(!("versions" in list.quotations[0]!));
  assert.equal(C.quotationSchema.parse(w.quote("get", [quote.id])).status, "cancelled");
});

test("conversion links one local invoice for the same party and waits for its upload", () => {
  const w = workspace();
  w.f.run("inventory", "openingStock", [{ mutationId: randomUUID(), itemId: w.itemId, godownId: "main", date: "2026-12-08", qtyMilli: 5000 }]);
  const model = new LocalWorkspaceModel(w.f.data, w.f.scope, w.f.now, randomUUID);
  const intent = C.financialIntentSchema.parse({ operation: "invoice.issue", input: {
    id: randomUUID(), mutationId: randomUUID(), kind: "sale", partyId: w.f.partyId, date: "2026-12-08", lines: [{ id: randomUUID(), itemId: w.itemId, qtyMilli: 1000 }],
  } });
  const invoice = planLocalFinancialCommand(model, buildFinancialCommand(model, intent, { ...device, counterCode: "F1" }, "INV/F1/2627/0001"));
  w.f.data.commands.push({ save: invoice, status: "pending", reconciled: false });
  const invoiceId = invoice.command.resourceId;
  const quote = w.create(), other = w.create();
  const converted = C.quotationSchema.parse(w.quote("convert", [quote.id, { mutationId: randomUUID(), baseVersion: 1, invoiceId }]));
  assert.deepEqual([converted.status, converted.invoiceId], ["converted", invoiceId]);
  assert.ok(w.f.data.commands.at(-1)!.save.command.dependsOn.includes(invoice.command.mutationId));
  assert.throws(() => w.quote("convert", [other.id, { mutationId: randomUUID(), baseVersion: 1, invoiceId }]), /already linked/);
  assert.throws(() => w.quote("convert", [quote.id, { mutationId: randomUUID(), baseVersion: 2, invoiceId }]), /converted/);
  assert.throws(() => w.quote("convert", [other.id, { mutationId: randomUUID(), baseVersion: 1, invoiceId: randomUUID() }]), /saved Sales Invoice/);
});

test("reviewed replanning keeps the device that issued the number", () => {
  const w = workspace();
  const quote = w.create();
  const original = w.f.data.commands.at(-1)!.save.command;
  w.f.data.commands[w.f.data.commands.length - 1] = { ...w.f.data.commands.at(-1)!, resolutionId: randomUUID() };
  // A reviewed retry replans the unchanged command without a platform device.
  const mutationId = randomUUID();
  const retry = C.localCommandSchema.parse({ ...original, mutationId, payload: { ...(original.payload as object), mutationId } });
  const save = planWorkspaceCommand(new LocalWorkspaceModel(w.f.data, w.f.scope, w.f.now, randomUUID), retry);
  assert.equal(C.quotationSchema.parse(save.result).deviceId, quote.deviceId);
});
