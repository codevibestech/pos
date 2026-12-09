import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import Database from "better-sqlite3";
import * as C from "@pos/contracts";
import { executeLocalWorkspace, localChangeSummaries } from "@pos/api-client";
import { DesktopWorkspace } from "./workspace.ts";
import { DesktopConflictRecovery } from "./conflicts.ts";
import { desktopMigrations } from "./migrations.ts";

async function fixture(t: TestContext) {
  const scratch = fileURLToPath(new URL("../../../.scratch/", import.meta.url));
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, "conflict-"));
  let workspace!: DesktopWorkspace;
  t.after(() => { workspace?.close(); rmSync(directory, { recursive: true, force: true }); });
  const scope = { userId: randomUUID(), businessId: randomUUID() },
    originalDevice = randomUUID();
  let device: string = originalDevice,
    online = true,
    owner = true,
    canWrite = true;
  let now = "2026-12-08T10:00:00.000Z";
  const options = {
    directory,
    scope,
    baseUrl: "https://conflict.test",
    protection: {
      encrypt: (value: string) => Buffer.from(value),
      decrypt: (value: Buffer) => value.toString(),
    },
  };
  workspace = await DesktopWorkspace.open(options);
  workspace.putConfirmed({
    entity: "godown",
    recordId: "main",
    version: 1,
    value: { id: "main", name: "Main Godown", address: null, version: 1, archived: false },
  });
  workspace.putConfirmed({
    entity: "item-settings",
    recordId: scope.businessId,
    version: 0,
    value: {
      businessId: scope.businessId,
      version: 0,
      values: C.defaultItemSettingsValues(),
      updatedAt: null,
      updatedByUserId: null,
    },
  });
  const partyId = randomUUID();
  const values = C.createPartySchema.parse({
    id: partyId,
    mutationId: randomUUID(),
    name: "Original party",
  });
  const { mutationId: _mutationId, ...profile } = values;
  workspace.putConfirmed({
    entity: "party",
    recordId: partyId,
    version: 1,
    value: {
      ...profile,
      businessId: scope.businessId,
      version: 1,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      openingEntry: null,
    },
  });
  const receipts = new Map<string, C.CommandReceipt>();
  const run = (area: "parties" | "inventory" | "business", operation: string, args: unknown[]) =>
    workspace.localTransaction(() =>
      executeLocalWorkspace({
        area,
        operation,
        args,
        scope,
        now,
        newId: randomUUID,
        read: () => workspace.localData(),
        commit: (save) => workspace.commit(save),
      }),
    );
  const failed = (id: string, status: "conflict" | "rejected" = "conflict") => {
    const save = workspace
      .localData()
      .commands.find((entry) => entry.save.command.mutationId === id)!.save;
    const receipt = C.commandReceiptSchema.parse({
      command: save.command,
      ...scope,
      deviceId: originalDevice,
      status,
      completedAt: now,
      appliedSeq: null,
      response: null,
      error: { code: "conflict", message: "Changed on another device." },
    });
    receipts.set(id, receipt);
    workspace.acknowledge(receipt);
    return receipt;
  };
  const make = () =>
    new DesktopConflictRecovery({
      now: () => now,
      newId: randomUUID,
      local: async <T>(
        selected: C.LocalWorkspaceScope,
        permission: C.OfflinePermission,
        work: (
          identity: C.AccountContext,
          db: DesktopWorkspace,
          permissions: readonly C.OfflinePermission[],
        ) => T,
      ) => {
        if (C.canonicalJson(selected) !== C.canonicalJson(scope)) throw Error("Wrong scope");
        if (!canWrite && !["workspace.read", "recovery.export"].includes(permission))
          throw Error("Write authorization expired");
        return work(
          { ...scope, deviceId: device, role: owner ? "owner" : "staff" },
          workspace,
          C.offlinePermissionsForRole(owner ? "owner" : "staff"),
        );
      },
      refresh: async () => {
        if (!online) throw Error("Offline");
      },
      verify: async (_scope, ids) => {
        if (!online || !owner) throw Error("Current owner access is required");
        return { deviceId: device, receipts: ids.map((id) => receipts.get(id) ?? null) };
      },
    });
  let recovery = make();
  const request = (body: Record<string, unknown>) => recovery.request({ ...body, scope });
  const chain = () => {
    const first = randomUUID(),
      second = randomUUID();
    run("parties", "patch", [
      partyId,
      { mutationId: first, baseVersion: 1, changes: { name: "First local name" } },
    ]);
    run("parties", "patch", [
      partyId,
      { mutationId: second, baseVersion: 2, changes: { city: "Local city" } },
    ]);
    failed(first);
    const current = C.partySchema.parse(workspace.readRecord("party", partyId)!.value);
    workspace.putConfirmed({
      entity: "party",
      recordId: partyId,
      version: 2,
      value: {
        ...current,
        name: "Downloaded server name",
        version: 2,
        updatedAt: "2026-12-08T09:00:00.000Z",
      },
    });
    return { first, second };
  };
  return {
    scope,
    partyId,
    now,
    options,
    receipts,
    originalDevice,
    run,
    failed,
    chain,
    request,
    advance: (ms: number) => {
      now = new Date(new Date(now).getTime() + ms).toISOString();
    },
    raw: (input: unknown) => recovery.request(input),
    get db() {
      return workspace;
    },
    setOnline(value: boolean) {
      online = value;
    },
    setOwner(value: boolean) {
      owner = value;
    },
    setWrites(value: boolean) {
      canWrite = value;
    },
    setDevice(value: string) {
      device = value;
    },
    restart: async () => {
      workspace.close();
      workspace = await DesktopWorkspace.open(options);
      recovery = make();
    },
  };
}
async function preview(
  f: Awaited<ReturnType<typeof fixture>>,
  rootId: string,
  action: "replace" | "discard" = "replace",
) {
  const result = await f.request({ operation: "preview", mutationId: rootId, action });
  assert.ok(result.ok, result.ok ? "" : result.message);
  return C.resolutionPreviewSchema.parse(result.value);
}

test("expired review previews never resolve changes and require a newly reviewed plan", async (t) => {
  const f = await fixture(t),
    { first } = f.chain();
  const proposed = await preview(f, first);
  f.advance(10 * 60 * 1000 + 1);
  const result = await f.request({ operation: "apply", reviewId: proposed.id });
  assert.ok(!result.ok && /expired/.test(result.message));
  assert.equal(f.db.resolutionFor(first), null);
});

test("reviewed version chains use fresh IDs, preserve originals and survive reopen and duplicate apply", async (t) => {
  const f = await fixture(t),
    { first, second } = f.chain();
  const original = C.canonicalJson(f.db.localData().commands.map((row) => row.save));
  const proposal = await preview(f, first);
  assert.equal(proposal.replacements.length, 2);
  assert.equal(C.patchPartySchema.parse(proposal.replacements[0]!.command.payload).baseVersion, 2);
  assert.equal(C.patchPartySchema.parse(proposal.replacements[1]!.command.payload).baseVersion, 3);
  assert.ok(
    proposal.replacements[1]!.command.dependsOn.includes(
      proposal.replacements[0]!.command.mutationId,
    ),
  );
  const [result, duplicate] = await Promise.all([
    f.request({ operation: "apply", reviewId: proposal.id }),
    f.request({ operation: "apply", reviewId: proposal.id }),
  ]);
  assert.ok(result.ok, result.ok ? "" : result.message);
  assert.deepEqual(duplicate, result);
  assert.deepEqual(await f.request({ operation: "apply", reviewId: proposal.id }), result);
  assert.equal(f.db.resolutionFor(first), proposal.id);
  assert.equal(f.db.resolutionFor(second), proposal.id);
  assert.equal(f.db.queueView().conflicts, 0);
  assert.equal(f.db.queueView().resolved, 2);
  assert.equal(f.db.readyCommands(Date.now()).length, 1);
  assert.equal(
    C.canonicalJson(
      f.db
        .localData()
        .commands.slice(0, 2)
        .map((row) => row.save),
    ),
    original,
  );
  await f.restart();
  assert.deepEqual(await f.request({ operation: "apply", reviewId: proposal.id }), result);
  assert.throws(
    () =>
      f.run("parties", "patch", [
        f.partyId,
        { mutationId: first, baseVersion: 1, changes: { name: "First local name" } },
      ]),
    /resolved/,
  );
  const db = new Database(f.db.filename);
  assert.throws(() => db.exec("DELETE FROM resolution_groups"), /immutable/);
  db.close();
});
test("discard retires only the unaccepted branch, preserves effect rows and blocks resolution rollback through backup", async (t) => {
  const f = await fixture(t),
    { first } = f.chain();
  const old = join(f.options.directory, "old.sqlite");
  await f.db.backup(old);
  const proposal = await preview(f, first, "discard");
  const result = await f.request({ operation: "apply", reviewId: proposal.id });
  assert.ok(result.ok);
  assert.equal(f.db.pending().length, 0);
  assert.equal(f.db.pendingEffects().length, 0);
  assert.equal(f.db.projectedRecord("party", f.partyId)!.version, 2);
  await assert.rejects(f.db.restore(old), /roll back recorded conflict decisions/);
  const current = join(f.options.directory, "current.sqlite");
  await f.db.backup(current);
  const fresh = await DesktopWorkspace.open({
    ...f.options,
    directory: join(f.options.directory, "recovered"),
  });
  try {
    await fresh.restore(current);
    assert.equal(fresh.queueView().resolved, 2);
    assert.equal(fresh.pending().length, 0);
    assert.equal(fresh.status().requiresOnlineValidation, true);
  } finally {
    fresh.close();
  }
});
test("stale previews and failed atomic resolution commits leave every original change intact and retryable", async (t) => {
  const f = await fixture(t),
    { first } = f.chain();
  const proposal = await preview(f, first);
  f.run("parties", "createCategory", [
    { id: randomUUID(), mutationId: randomUUID(), name: "Unrelated new category" },
  ]);
  const stale = await f.request({ operation: "apply", reviewId: proposal.id });
  assert.ok(!stale.ok && /changed after review/.test(stale.message));
  assert.equal(f.db.resolutionFor(first), null);
  const next = await preview(f, first);
  const before = f.db.localData().commands.length;
  const connection = new Database(f.db.filename);
  connection.exec(
    "CREATE TRIGGER fail_resolution BEFORE INSERT ON resolution_groups BEGIN SELECT RAISE(ABORT,'synthetic decision failure'); END;",
  );
  const failed = await f.request({ operation: "apply", reviewId: next.id });
  assert.equal(failed.ok, false);
  assert.equal(f.db.localData().commands.length, before);
  assert.equal(f.db.resolutionFor(first), null);
  connection.exec("DROP TRIGGER fail_resolution");
  connection.close();
  assert.equal((await f.request({ operation: "apply", reviewId: next.id })).ok, true);
});
test("owner, scope, device, online verification and write expiry are enforced for recovery", async (t) => {
  const f = await fixture(t),
    { first } = f.chain();
  f.setOnline(false);
  assert.equal(
    (await f.request({ operation: "preview", mutationId: first, action: "discard" })).ok,
    false,
  );
  f.setOnline(true);
  f.setDevice(randomUUID());
  assert.equal(
    (await f.request({ operation: "preview", mutationId: first, action: "discard" })).ok,
    false,
  );
  f.setDevice(f.originalDevice);
  f.setOwner(false);
  assert.equal((await f.request({ operation: "inspect", mutationId: first })).ok, false);
  f.setOwner(true);
  assert.equal(
    (
      await f.raw({
        operation: "inspect",
        mutationId: first,
        scope: { userId: randomUUID(), businessId: f.scope.businessId },
      })
    ).ok,
    false,
  );
  f.setWrites(false);
  assert.equal(
    (await f.request({ operation: "preview", mutationId: first, action: "replace" })).ok,
    false,
  );
  const keep = await preview(f, first, "discard");
  assert.equal((await f.request({ operation: "apply", reviewId: keep.id })).ok, true);
});
test("unrelated uploads stay ready and resolved stock projections are retired without deleting local facts", async (t) => {
  const f = await fixture(t);
  const id = randomUUID();
  f.run("inventory", "createItem", [{ id, name: "Stock item" }]);
  // A separate rejected adjustment is a root; its dependent adjustment remains blocked.
  const first = randomUUID(),
    second = randomUUID();
  f.run("inventory", "adjustStock", [
    { mutationId: first, itemId: id, godownId: "main", qtyMilli: 1000, date: "2026-12-01" },
  ]);
  f.failed(first);
  f.run("inventory", "adjustStock", [
    { mutationId: second, itemId: id, godownId: "main", qtyMilli: 500, date: "2026-12-01" },
  ]);
  const independent = randomUUID();
  f.run("parties", "createCategory", [
    { id: randomUUID(), mutationId: independent, name: "Independent" },
  ]);
  assert.ok(f.db.readyCommands(Date.now()).some((row) => row.command.mutationId === independent));
  assert.equal(
    localChangeSummaries(f.db.localData()).find((row) => row.mutationId === second)?.status,
    "blocked",
  );
  const proposal = await preview(f, first, "discard");
  assert.equal((await f.request({ operation: "apply", reviewId: proposal.id })).ok, true);
  const balance = f.run("inventory", "balances", [{ itemId: id }]) as { totalQtyMilli: number };
  assert.equal(balance.totalQtyMilli, 0);
  const inspect = new Database(f.db.filename);
  assert.equal(
    (inspect.prepare("SELECT count(*) AS n FROM stock_facts").get() as { n: number }).n,
    2,
  );
  inspect.close();
});
test("an upgrade to resolution storage keeps queued work and an abandoned review requires a fresh preview after restart", async (t) => {
  const f = await fixture(t),
    { first } = f.chain();
  const proposal = await preview(f, first);
  await f.restart();
  assert.equal((await f.request({ operation: "apply", reviewId: proposal.id })).ok, false);
  const directory = join(f.options.directory, "legacy");
  const legacy = await DesktopWorkspace.open(
    { ...f.options, directory },
    desktopMigrations.slice(0, 4),
  );
  legacy.commit(f.db.pending().find((save) => save.command.mutationId === first));
  legacy.close();
  const upgraded = await DesktopWorkspace.open({ ...f.options, directory });
  assert.equal(upgraded.status().schemaVersion, desktopMigrations.at(-1)!.version);
  assert.equal(upgraded.pending().length, 1);
  upgraded.close();
});

test("unexpected accepted results are retained and cannot be discarded as a failed dependent chain", async (t) => {
  const f = await fixture(t),
    { first, second } = f.chain();
  const save = f.db
    .localData()
    .commands.find((row) => row.save.command.mutationId === second)!.save;
  f.receipts.set(
    second,
    C.commandReceiptSchema.parse({
      command: save.command,
      ...f.scope,
      deviceId: f.originalDevice,
      status: "accepted",
      completedAt: f.now,
      appliedSeq: 10,
      response: save.result,
      error: null,
    }),
  );
  const result = await f.request({ operation: "preview", mutationId: first, action: "discard" });
  assert.ok(!result.ok && /already accepted/.test(result.message));
  assert.equal(
    f.db.localData().commands.find((row) => row.save.command.mutationId === second)!.status,
    "accepted",
  );
  assert.equal(f.db.resolutionFor(first), null);
  assert.equal((await f.request({ operation: "inspect", mutationId: first })).ok, true);
});

test("a recovery file with missing resolution links cannot resurrect discarded changes", async (t) => {
  const f = await fixture(t),
    { first } = f.chain();
  const proposal = await preview(f, first, "discard");
  assert.equal((await f.request({ operation: "apply", reviewId: proposal.id })).ok, true);
  const file = join(f.options.directory, "altered.sqlite");
  await f.db.backup(file);
  const changed = new Database(file);
  changed.exec(
    "DROP TRIGGER immutable_resolution_member_delete; DELETE FROM resolution_members; CREATE TRIGGER immutable_resolution_member_delete BEFORE DELETE ON resolution_members BEGIN SELECT RAISE(ABORT,'Resolution decisions are immutable'); END;",
  );
  changed.close();
  const target = await DesktopWorkspace.open({
    ...f.options,
    directory: join(f.options.directory, "fresh-target"),
  });
  try {
    await assert.rejects(target.restore(file), /Resolution recovery identities/);
    assert.equal(target.localData().commands.length, 0);
  } finally {
    target.close();
  }
});
