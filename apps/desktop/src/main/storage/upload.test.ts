import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import Database from "better-sqlite3";
import { uploadWorkspaceCommands } from "@pos/api-client";
import {
  commandReceiptSchema,
  localSaveSchema,
  type CommandReceipt,
  type LocalSave,
  downloadManifestSchema,
  downloadDatasetsForCapabilities,
  downloadEntrySchema,
  businessCatalogs,
  defaultItemSettingsValues,
} from "@pos/contracts";
import { DesktopWorkspace } from "./workspace.ts";

function fixture(t: TestContext) {
  const scratch = fileURLToPath(new URL("../../../.scratch/", import.meta.url));
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, "upload-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const scope = { userId: randomUUID(), businessId: randomUUID() },
    deviceId = randomUUID();
  const options = {
    directory,
    scope,
    baseUrl: "https://upload.test",
    protection: {
      encrypt: (value: string) => Buffer.from(value),
      decrypt: (value: Buffer) => value.toString(),
    },
  };
  const intent = (dependsOn: string[] = []) => {
    const mutationId = randomUUID(),
      id = randomUUID();
    return localSaveSchema.parse({
      command: {
        mutationId,
        operation: "stock.adjust",
        resourceId: id,
        dependsOn,
        payload: { mutationId, itemId: id, godownId: "main", qtyMilli: 1000, date: "2026-12-07" },
      },
      stock: [
        {
          id: randomUUID(),
          itemId: id,
          godownId: "main",
          qtyMilli: 1000,
          reason: "adjustment",
          refId: mutationId,
          date: "2026-12-07",
          note: null,
          createdAt: "2026-12-07T00:00:00.000Z",
        },
      ],
    });
  };
  const receipt = (save: LocalSave, status: CommandReceipt["status"] = "accepted") =>
    commandReceiptSchema.parse({
      command: save.command,
      ...scope,
      deviceId,
      status,
      completedAt: "2026-12-08T00:00:00.000Z",
      appliedSeq: status === "accepted" ? 10 : null,
      response: status === "accepted" ? { movements: save.stock } : null,
      error:
        status === "accepted"
          ? null
          : { code: "conflict", message: "Stock changed on another counter." },
    });
  return { options, deviceId, open: () => DesktopWorkspace.open(options), intent, receipt };
}
test("lost upload response recovers its result after reopen without repeating a write; echo retires effects atomically", async (t) => {
  const f = fixture(t);
  const save = f.intent();
  let store = await f.open();
  store.commit(save);
  const result = f.receipt(save);
  let creates = 0,
    now = 1000;
  const api = {
    push: async () => {
      creates++;
      throw new Error("Lost response");
    },
    command: async () => ({ receipt: result }),
  };
  await assert.rejects(uploadWorkspaceCommands({ store, api, now: () => now }), /Lost response/);
  assert.equal(store.readyCommands(now).length, 0);
  store.close();
  store = await f.open();
  now = 5000;
  await uploadWorkspaceCommands({ store, api, now: () => now });
  assert.equal(creates, 1);
  assert.equal(store.queueView().accepted, 1);
  assert.equal(store.queueView().awaitingDownload, 1);
  assert.equal(store.pendingEffects().length, 1);
  const { userId, businessId } = f.options.scope;
  const time = "2026-12-08T00:00:00.000Z";
  const record = (entity: string, recordId: string, version: number, value: unknown) =>
    downloadEntrySchema.parse({ kind: "record", record: { entity, recordId, version, value } });
  const entries = [
    record("business", businessId, 1, {
      id: businessId,
      name: "Synthetic",
      phone: null,
      email: null,
      billingAddress: null,
      stateCode: 29,
      pincode: null,
      city: null,
      gstRegistered: null,
      gstin: null,
      panNumber: null,
      businessTypes: [],
      industryType: null,
      registrationType: null,
      customFields: [],
      version: 1,
      updatedAt: time,
      updatedByUserId: userId,
    }),
    record("business-catalogs", businessId, 1, businessCatalogs),
    record("item-settings", businessId, 0, {
      businessId,
      version: 0,
      updatedAt: null,
      updatedByUserId: null,
      values: defaultItemSettingsValues(),
    }),
    record("godown", "main", 1, {
      id: "main",
      name: "Main Godown",
      address: null,
      version: 1,
      archived: false,
    }),
    downloadEntrySchema.parse({ kind: "stock", value: { ...save.stock[0]!, id: randomUUID() } }),
  ];
  const id = randomUUID();
  store.prepareDownload({ requestId: id, cursor: null, formatVersion: 1 });
  store.beginDownload(
    downloadManifestSchema.parse({
      id,
      baseCursor: null,
      formatVersion: 1,
      userId,
      businessId,
      deviceId: f.deviceId,
      role: "owner",
      membershipSessionVersion: 1,
      mode: "bootstrap",
      headSeq: 10,
      datasets: downloadDatasetsForCapabilities(),
      rowCount: entries.length,
      createdAt: time,
      expiresAt: "2026-12-09T00:00:00.000Z",
    }),
  );
  store.stageDownload({ downloadId: id, offset: 0, entries, nextOffset: null });
  store.finishDownload();
  assert.equal(store.pendingEffects().length, 0);
  assert.equal(store.queueView().awaitingDownload, 0);
  assert.equal(store.readConfirmedFacts("stock").length, 1);
  const reordered = {
    ...result,
    response: {
      movements:
        result.response && typeof result.response === "object" && "movements" in result.response
          ? (result.response as { movements: object[] }).movements.map((row) =>
              Object.fromEntries(Object.entries(row).reverse()),
            )
          : [],
    },
  };
  store.acknowledge(reordered);
  store.close();
  store = await f.open();
  assert.equal(store.queueView().accepted, 1);
  store.close();
});
test("dependencies wait for parents, conflicts block only dependents, and acknowledgement rejects changed identities", async (t) => {
  const f = fixture(t);
  const store = await f.open();
  try {
    const parent = f.intent(),
      child = f.intent([parent.command.mutationId]),
      other = f.intent();
    for (const save of [parent, child, other]) store.commit(save);
    assert.deepEqual(
      new Set(store.readyCommands(0).map((row) => row.command.mutationId)),
      new Set([parent.command.mutationId, other.command.mutationId]),
    );
    store.acknowledge(f.receipt(parent, "conflict"));
    assert.deepEqual(
      store.readyCommands(0).map((row) => row.command.mutationId),
      [other.command.mutationId],
    );
    assert.equal(store.queueView().conflicts, 1);
    assert.throws(
      () => store.acknowledge({ ...f.receipt(other), businessId: randomUUID() }),
      /does not match/,
    );
    assert.equal(store.queueView().pending, 2);
  } finally {
    store.close();
  }
});
test("recovery validates and retains accepted, attempted and conflicting commands", async (t) => {
  const f = fixture(t);
  let store = await f.open();
  const accepted = f.intent(),
    conflict = f.intent(),
    attempted = f.intent();
  for (const save of [accepted, conflict, attempted]) store.commit(save);
  store.acknowledge(f.receipt(accepted));
  store.acknowledge(f.receipt(conflict, "rejected"));
  store.beginAttempt(attempted.command.mutationId, 1000);
  const backup = join(f.options.directory, "mixed.sqlite");
  await store.backup(backup);
  const view = store.queueView();
  store.close();
  const empty = await DesktopWorkspace.open({
    ...f.options,
    directory: join(f.options.directory, "restored"),
  });
  await empty.restore(backup);
  assert.deepEqual(empty.queueView(), view);
  assert.equal(empty.pendingEffects().length, 3);
  assert.equal(empty.status().requiresOnlineValidation, true);
  empty.close();
});
test("receipt write failure leaves all command effects pending and retryable", async (t) => {
  const f = fixture(t);
  const store = await f.open();
  try {
    const save = f.intent();
    store.commit(save);
    const db = (store as unknown as { db: Database.Database }).db;
    db.exec(
      "CREATE TRIGGER fail_receipt BEFORE UPDATE OF result ON pending_commands BEGIN SELECT RAISE(ABORT,'receipt fault'); END",
    );
    assert.throws(() => store.acknowledge(f.receipt(save)), /receipt fault/);
    assert.equal(store.queueView().pending, 1);
    assert.equal(store.pendingEffects().length, 1);
    db.exec("DROP TRIGGER fail_receipt");
    store.acknowledge(f.receipt(save));
    assert.equal(store.queueView().accepted, 1);
  } finally {
    store.close();
  }
});

test("pre-upload legacy create intents retain their original recovery hash while normalizing client IDs", async (t) => {
  const f = fixture(t);
  const store = await f.open();
  try {
    const mutationId = randomUUID(),
      resourceId = randomUUID();
    const saved = localSaveSchema.parse({
      command: {
        mutationId,
        operation: "godown.create",
        resourceId,
        payload: { mutationId, name: "Legacy room" },
      },
    });
    store.commit(saved);
    const db = (store as unknown as { db: Database.Database }).db;
    const row = db
      .prepare("SELECT payload FROM pending_commands WHERE mutation_id=?")
      .get(mutationId) as { payload: Buffer };
    const envelope = JSON.parse(row.payload.toString());
    delete envelope.value.command.payload.id;
    const { createHash } = await import("node:crypto");
    db.prepare("UPDATE pending_commands SET payload=?,intent_hash=? WHERE mutation_id=?").run(
      Buffer.from(JSON.stringify(envelope)),
      createHash("sha256").update(JSON.stringify(envelope.value)).digest("hex"),
      mutationId,
    );
    assert.equal(store.readyCommands(0)[0]?.command.resourceId, resourceId);
    store.commit(saved);
    assert.equal(store.queueView().pending, 1);
  } finally {
    store.close();
  }
});
