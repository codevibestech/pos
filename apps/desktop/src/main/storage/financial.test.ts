import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import Database from "better-sqlite3";
import { spawnSync } from "node:child_process";
import * as C from "@pos/contracts";
import { financialTestFixture } from "../../../../../packages/api-client/src/testing/financial-fixture.ts";
import { DesktopWorkspace } from "./workspace.ts";

const now = "2026-12-08T10:00:00.000Z";
const scratch = resolve("apps/desktop/.scratch");
async function setup(t: import("node:test").TestContext) {
  const f = financialTestFixture(randomUUID),
    itemId = f.item({ type: "service", salePricePaise: 10000 });
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, "financial-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const options = {
    directory,
    baseUrl: "https://financial.synthetic.invalid",
    scope: f.scope,
    protection: {
      encrypt: (value: string) => Buffer.from(value),
      decrypt: (value: Buffer) => value.toString(),
    },
  };
  let workspace = await DesktopWorkspace.open(options);
  t.after(() => workspace.close());
  for (const record of f.data.records) workspace.putConfirmed(record);
  for (const row of f.data.commands) workspace.commit(row.save);
  const deviceId = randomUUID();
  workspace.putConfirmed({
    entity: "device-series",
    recordId: deviceId,
    version: 0,
    value: { id: deviceId, counterCode: "F1", financialVersion: 1, nextByYear: { "2627": 11 } },
  });
  const claims = C.offlineGrantClaimsSchema.parse({
    version: 1,
    financialVersion: 1,
    counterCode: "F1",
    issuer: "pos-api",
    audience: "pos-offline",
    keyId: "a".repeat(64),
    ...f.scope,
    businessName: "Synthetic",
    deviceId,
    membershipSessionVersion: 1,
    role: "owner",
    permissions: C.offlinePermissionsForRole("owner", true),
    policyVersion: 1,
    issuedAt: 1796688000,
    expiresAt: 1797292800,
    nonce: randomUUID(),
  });
  const intent = () =>
    C.financialIntentSchema.parse({
      operation: "invoice.issue",
      input: {
        id: randomUUID(),
        mutationId: randomUUID(),
        partyId: f.partyId,
        kind: "sale",
        date: "2026-12-08",
        lines: [{ id: randomUUID(), itemId, qtyMilli: 1000 }],
      },
    });
  return {
    f,
    itemId,
    options,
    claims,
    intent,
    get workspace() {
      return workspace;
    },
    async reopen() {
      workspace.close();
      workspace = await DesktopWorkspace.open(options);
      return workspace;
    },
  };
}
test("native financial numbering, exact retry, fiscal year and snapshots survive restart", async (t) => {
  const f = await setup(t),
    input = f.intent();
  const result = C.transactionResponseSchema.parse(
    f.workspace.issueFinancial(input, f.claims, now, randomUUID),
  );
  assert.equal(result.transaction.number, "INV/F1/2627/0011");
  assert.equal(f.workspace.financialIssues().length, 1);
  await f.reopen();
  assert.deepEqual(
    f.workspace.issueFinancial(input, f.claims, "2026-12-09T10:00:00.000Z", randomUUID),
    result,
  );
  assert.equal(
    C.transactionResponseSchema.parse(
      f.workspace.issueFinancial(f.intent(), f.claims, now, randomUUID),
    ).transaction.number,
    "INV/F1/2627/0012",
  );
  const other = f.intent();
  if (other.operation === "invoice.issue") other.input.date = "2027-04-01";
  assert.equal(
    C.transactionResponseSchema.parse(
      f.workspace.issueFinancial(other, f.claims, "2027-04-01T10:00:00.000Z", randomUUID),
    ).transaction.number,
    "INV/F1/2728/0001",
  );
  const db = new Database(f.workspace.filename);
  assert.throws(() => db.exec("DELETE FROM financial_issues"), /immutable/);
  db.close();
});
test("failed outer commit rolls back consumed number, command, issued snapshot and ledger together", async (t) => {
  const f = await setup(t),
    input = f.intent(),
    before = f.workspace.localData().commands.length;
  const db = new Database(f.workspace.filename);
  db.exec(
    "CREATE TRIGGER fail_financial BEFORE INSERT ON ledger_facts WHEN new.source='ledger' BEGIN SELECT RAISE(ABORT,'synthetic disk failure'); END;",
  );
  assert.throws(() => f.workspace.issueFinancial(input, f.claims, now, randomUUID));
  assert.equal(f.workspace.financialIssues().length, 0);
  assert.equal(f.workspace.localData().commands.length, before);
  db.exec("DROP TRIGGER fail_financial");
  db.close();
  assert.equal(
    C.transactionResponseSchema.parse(f.workspace.issueFinancial(input, f.claims, now, randomUUID))
      .transaction.number,
    "INV/F1/2627/0011",
  );
});
test("backup restore cannot roll back issued history even after all commands were accepted", async (t) => {
  const f = await setup(t),
    filename = join(f.options.directory, "before.sqlite");
  await f.workspace.backup(filename);
  f.workspace.issueFinancial(f.intent(), f.claims, now, randomUUID);
  for (const row of f.workspace.localData().commands)
    f.workspace.acknowledge(
      C.commandReceiptSchema.parse({
        command: row.save.command,
        ...f.f.scope,
        deviceId: f.claims.deviceId,
        status: "accepted",
        completedAt: now,
        appliedSeq: 1,
        response: row.save.result ?? null,
        error: null,
      }),
    );
  await assert.rejects(f.workspace.restore(filename), /roll back issued documents/);
  assert.equal(f.workspace.financialIssues().length, 1);
});
test("financial writes reject mismatched device capability and altered retry requests", async (t) => {
  const f = await setup(t),
    input = f.intent();
  assert.throws(
    () => f.workspace.issueFinancial(input, { ...f.claims, counterCode: "OTHER" }, now, randomUUID),
    /registered device series/,
  );
  const result = f.workspace.issueFinancial(input, f.claims, now, randomUUID);
  const changed = structuredClone(input);
  if (changed.operation === "invoice.issue") changed.input.note = "different";
  assert.throws(
    () => f.workspace.issueFinancial(changed, f.claims, now, randomUUID),
    /Retry identity/,
  );
  assert.deepEqual(f.workspace.issueFinancial(input, f.claims, now, randomUUID), result);
});

for (const commit of [false, true])
  test(`abrupt process exit ${commit ? "after" : "before"} commit preserves atomic issued history and number allocation`, async (t) => {
    const f = await setup(t),
      input = f.intent();
    f.workspace.close();
    const source = `import {DesktopWorkspace} from ${JSON.stringify(new URL("./workspace.ts", import.meta.url).href)};import {randomUUID} from 'node:crypto';
 const value=JSON.parse(process.env.POS_FINANCIAL_FIXTURE);const workspace=await DesktopWorkspace.open({...value.options,protection:{encrypt:value=>Buffer.from(value),decrypt:value=>value.toString()}});
 ${commit ? "workspace.issueFinancial(value.input,value.claims,value.now,randomUUID);process.exit(0);" : "workspace.localTransaction(()=>{workspace.issueFinancial(value.input,value.claims,value.now,randomUUID);process.exit(0);});"}`;
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
      env: {
        ...process.env,
        POS_FINANCIAL_FIXTURE: JSON.stringify({
          options: {
            directory: f.options.directory,
            baseUrl: f.options.baseUrl,
            scope: f.options.scope,
          },
          input,
          claims: f.claims,
          now,
        }),
      },
      encoding: "utf8",
      timeout: 20000,
    });
    assert.equal(result.status, 0, result.stderr);
    await f.reopen();
    assert.equal(f.workspace.financialIssues().length, commit ? 1 : 0);
    const next = C.transactionResponseSchema.parse(
      f.workspace.issueFinancial(f.intent(), f.claims, now, randomUUID),
    );
    assert.equal(next.transaction.number, commit ? "INV/F1/2627/0012" : "INV/F1/2627/0011");
  });

test("revision preview uses local facts without reserving an event or changing the queue", async (t) => {
  const f = await setup(t),
    result = C.transactionResponseSchema.parse(
      f.workspace.issueFinancial(f.intent(), f.claims, now, randomUUID),
    );
  const source = result.transaction;
  const { invoiceRevisionFields } = await import("@pos/api-client");
  const fields = invoiceRevisionFields(source);
  fields.lines[0]!.ratePaise = 20000;
  const intent = {
    operation: "invoice.revise",
    transactionId: source.id,
    input: {
      id: randomUUID(),
      mutationId: randomUUID(),
      baseVersion: 1,
      effectiveDate: source.date,
      reason: "Preview correction",
      invoice: fields,
    },
  };
  const before = f.workspace.localData().commands.length;
  const preview = C.transactionResponseSchema.parse(
    f.workspace.previewFinancialRevision(intent, f.claims, now, randomUUID),
  );
  assert.equal(preview.transaction.version, 2);
  assert.equal(preview.transaction.totals.totalPaise, 20000);
  assert.equal(f.workspace.localData().commands.length, before);
  assert.equal(f.workspace.financialIssues().length, 1);
  f.workspace.issueFinancial(intent, f.claims, now, randomUUID);
  assert.equal(f.workspace.financialIssues().length, 2);
});
