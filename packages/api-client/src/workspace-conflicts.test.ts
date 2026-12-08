import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as C from "@pos/contracts";
import { executeLocalWorkspace } from "./workspace-local.ts";
import {
  previewLocalResolution,
  inspectLocalChange,
  localChangeSummaries,
} from "./workspace-conflicts.ts";

function fixture() {
  const scope = { userId: randomUUID(), businessId: randomUUID() },
    now = "2026-12-08T10:00:00.000Z";
  const data: C.LocalWorkspaceData = { records: [], stock: [], ledger: [], commands: [] };
  const run = (operation: string, args: unknown[], area: "parties" | "inventory" = "parties") =>
    executeLocalWorkspace({
      area,
      operation,
      args,
      scope,
      now,
      newId: randomUUID,
      read: () => data,
      commit: (save) => data.commands.push({ save, status: "pending", reconciled: false }),
    });
  const fail = (id: string) => {
    const entry = data.commands.find((row) => row.save.command.mutationId === id)!;
    entry.status = "conflict";
  };
  const propose = (id: string, extra: Partial<Parameters<typeof previewLocalResolution>[0]> = {}) =>
    previewLocalResolution({
      data,
      scope,
      rootId: id,
      action: "replace",
      newRecords: false,
      now,
      newId: randomUUID,
      ...extra,
    });
  return { scope, now, data, run, fail, propose };
}
test("duplicate record recovery assigns new identities and maps dependent references without editing original text", () => {
  const f = fixture(),
    id = randomUUID(),
    root = randomUUID(),
    child = randomUUID();
  f.run("create", [{ id, mutationId: root, name: id }]);
  f.run("patch", [
    id,
    { mutationId: child, baseVersion: 1, changes: { city: "Later local edit" } },
  ]);
  f.fail(root);
  const original = f.data.commands[0]!.save.records.find((row) => row.entity === "party")!;
  f.data.records.push(original);
  assert.throws(() => f.propose(root), /already exists/);
  assert.throws(
    () =>
      f.propose(root, {
        newRecords: true,
        corrections: [
          { mutationId: root, payload: { ...f.data.commands[0]!.save.command.payload, name: "" } },
        ],
      }),
    (error: unknown) =>
      error instanceof Error &&
      "issues" in error &&
      Array.isArray(error.issues) &&
      error.issues.some((issue) => issue.path?.includes("name")),
  );

  const proposal = f.propose(root, { newRecords: true });
  const next = proposal.replacements[0]!.command;
  assert.notEqual(next.resourceId, id);
  assert.equal(C.createPartySchema.parse(next.payload).name, id);
  assert.equal(proposal.replacements[1]!.command.resourceId, next.resourceId);
  assert.ok(proposal.replacements[1]!.command.dependsOn.includes(next.mutationId));
  assert.equal(f.data.commands[0]!.save.command.resourceId, id);
  assert.equal(f.data.commands[0]!.status, "conflict");
});
test("archived dependency recovery needs an explicit corrected value and cannot bypass current validation", () => {
  const f = fixture(),
    categoryId = randomUUID(),
    definitionMutation = randomUUID();
  f.run("createCategory", [
    { id: categoryId, mutationId: definitionMutation, name: "Old category" },
  ]);
  const definition = f.data.commands[0]!.save.records[0]!;
  f.data.records.push(definition);
  f.data.commands = [];
  const root = randomUUID(),
    id = randomUUID();
  f.run("create", [{ id, mutationId: root, name: "Party", categoryId }]);
  f.fail(root);
  const value = C.partyDefinitionSchema.parse(definition.value);
  f.data.records[0] = C.localRecordSchema.parse({
    ...definition,
    version: 2,
    value: { ...value, version: 2, archivedAt: f.now },
  });
  assert.throws(() => f.propose(root), /active party category/);
  const proposal = f.propose(root, {
    corrections: [
      {
        mutationId: root,
        payload: { ...f.data.commands[0]!.save.command.payload, categoryId: null },
      },
    ],
  });
  assert.equal(
    C.createPartySchema.parse(proposal.replacements[0]!.command.payload).categoryId,
    null,
  );
  assert.throws(
    () => f.propose(root, { corrections: [{ mutationId: randomUUID(), payload: {} }] }),
    /displayed dependent/,
  );
});
test("invalidated opening eligibility cannot be forced during reviewed resubmission", () => {
  const f = fixture(),
    partyId = randomUUID();
  f.run("create", [{ id: partyId, mutationId: randomUUID(), name: "Opening party" }]);
  const master = f.data.commands[0]!.save.records.find((row) => row.entity === "party")!;
  f.data.records.push(master);
  f.data.commands = [];
  const root = randomUUID();
  f.run("createOpeningEntry", [
    partyId,
    {
      mutationId: root,
      baseVersion: 1,
      openingEntry: { id: randomUUID(), amountPaise: 12501, asOfDate: "2026-12-01" },
    },
  ]);
  f.fail(root);
  f.data.ledger.push(
    C.localLedgerFactSchema.parse({
      id: randomUUID(),
      partyId,
      date: "2026-12-02",
      kind: "payment-in",
      referenceId: randomUUID(),
      note: null,
      amountPaise: -1000,
      createdAt: f.now,
      source: "ledger",
    }),
  );
  assert.throws(() => f.propose(root), /accounting history/);
  const keep = f.propose(root, { action: "discard" });
  assert.equal(keep.replacements.length, 0);
  assert.equal(f.data.ledger.length, 1);
  assert.equal(f.data.commands[0]!.save.ledger[0]!.amountPaise, 12501);
});
test("blocked changes expose their failed ancestor for review and unrelated commands stay outside the proposal", () => {
  const f = fixture(),
    id = randomUUID(),
    root = randomUUID(),
    child = randomUUID();
  f.run("create", [{ id, mutationId: root, name: "First" }]);
  f.run("patch", [id, { mutationId: child, baseVersion: 1, changes: { city: "Later" } }]);
  assert.equal(
    localChangeSummaries(f.data).find((row) => row.mutationId === child)?.status,
    "pending",
  );
  const grandchild = randomUUID();
  f.run("patch", [id, { mutationId: grandchild, baseVersion: 2, changes: { city: "Third" } }]);
  f.fail(root);
  assert.equal(
    localChangeSummaries(f.data).find((row) => row.mutationId === grandchild)?.status,
    "blocked",
  );
  f.run("createCategory", [{ id: randomUUID(), mutationId: randomUUID(), name: "Independent" }]);
  const inspection = inspectLocalChange(f.data, child, null);
  assert.equal(inspection.change.status, "blocked");
  assert.equal(inspection.blockers[0]!.mutationId, root);
  const preview = f.propose(root);
  assert.equal(preview.replacements.length, 3);
  assert.equal(f.data.commands.length, 4);
});

test("reviewed batch transfers recheck downloaded availability and preserve rejected stock effects", () => {
  const f = fixture(),
    itemId = randomUUID(),
    batchId = randomUUID(),
    godownId = randomUUID();
  for (const [recordId, name] of [
    ["main", "Main Godown"],
    [godownId, "Second"],
  ])
    f.data.records.push(
      C.localRecordSchema.parse({
        entity: "godown",
        recordId,
        version: 1,
        value: { id: recordId, name, address: null, version: 1, archived: false },
      }),
    );
  f.data.records.push(
    C.localRecordSchema.parse({
      entity: "item-settings",
      recordId: f.scope.businessId,
      version: 0,
      value: {
        businessId: f.scope.businessId,
        version: 0,
        updatedAt: null,
        updatedByUserId: null,
        values: C.defaultItemSettingsValues(),
      },
    }),
  );
  f.run(
    "createItem",
    [
      { id: itemId, name: "Batch rice", tracking: { mode: "batch", batches: [] } },
      {
        mutationId: randomUUID(),
        action: "save",
        itemId,
        baseVersion: 1,
        batch: {
          id: batchId,
          number: "LOT",
          openingDate: "2026-12-01",
          openingAllocations: [{ godownId: "main", qtyMilli: 2000 }],
        },
      },
    ],
    "inventory",
  );
  const records = new Map(f.data.records.map((row) => [row.entity + ":" + row.recordId, row]));
  for (const entry of f.data.commands) {
    for (const row of entry.save.records) records.set(row.entity + ":" + row.recordId, row);
    f.data.stock.push(...entry.save.stock);
  }
  f.data.records = [...records.values()];
  f.data.commands = [];
  const root = randomUUID();
  f.run(
    "transferBatch",
    [
      {
        mutationId: root,
        action: "transfer",
        itemId,
        batchId,
        fromGodownId: "main",
        toGodownId: godownId,
        qtyMilli: 1500,
        date: "2026-12-02",
      },
    ],
    "inventory",
  );
  f.fail(root);
  const original = structuredClone(f.data.commands[0]!.save);
  f.data.stock.push(
    C.stockMovementSchema.parse({
      ...f.data.stock[0],
      id: randomUUID(),
      refId: randomUUID(),
      date: "2026-12-02",
      reason: "adjustment",
      qtyMilli: -1000,
    }),
  );
  assert.throws(() => f.propose(root), /Insufficient batch stock/);
  const proposal = f.propose(root, {
    corrections: [{ mutationId: root, payload: { ...original.command.payload, qtyMilli: 750 } }],
  });
  assert.deepEqual(
    proposal.replacements[0]!.stock.map((row) => row.qtyMilli),
    [-750, 750],
  );
  assert.deepEqual(f.data.commands[0]!.save, original);
});
