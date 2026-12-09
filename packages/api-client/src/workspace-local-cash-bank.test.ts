import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as C from "@pos/contracts";
import { executeLocalWorkspace, localWorkspacePermission } from "./workspace-local.ts";
import { financialTestFixture } from "./testing/financial-fixture.ts";

test("offline Cash & Bank entries queue an upload, apply locally and follow the API rules", () => {
  const f = financialTestFixture(randomUUID);
  const bankId = randomUUID();
  f.add("bank-account", bankId, C.bankAccountSchema.parse({
    id: bankId, businessId: f.scope.businessId, version: 1, name: "Synthetic bank", details: null, upiId: null,
    createdAt: f.now, updatedAt: f.now, updatedByUserId: f.scope.userId, archivedAt: null,
    openingEntry: { id: randomUUID(), businessId: f.scope.businessId, bankAccountId: bankId, amountPaise: 10_000, asOfDate: "2026-04-01", createdAt: f.now, createdByUserId: f.scope.userId },
  }), 1);
  const run = (operation: C.CashBankWorkspaceOperation, args: unknown[]) => executeLocalWorkspace({
    area: "cashBank", operation, args, scope: f.scope, now: f.now, newId: randomUUID,
    read: () => f.data, commit: (save) => { f.data.commands.push({ save, status: "pending", reconciled: false }); },
  });
  const entry = (value: object) => run("createEntry", [{ id: randomUUID(), mutationId: randomUUID(), kind: "add", account: "cash", amountPaise: 100, date: "2026-12-01", ...value }]);
  assert.deepEqual([localWorkspacePermission("cashBank", "summary"), localWorkspacePermission("cashBank", "createEntry")], ["party-bank.read", "cash-bank.entry"]);
  entry({ kind: "cash-opening", amountPaise: 1000, date: "2026-04-01" });
  const transfer = C.cashBankEntryResponseSchema.parse(entry({ kind: "transfer", account: "cash", toAccount: bankId, amountPaise: 400 }));
  assert.throws(() => entry({ kind: "cash-opening", date: "2026-04-01" }), /already has an opening/);
  assert.throws(() => entry({ date: "2026-12-09" }), /earlier date/);
  const command = f.data.commands.at(-1)!.save.command;
  assert.deepEqual([command.operation, command.resourceId], ["cash-bank.entry", transfer.entry.id]);
  const summary = C.cashBankSummarySchema.parse(run("summary", []));
  assert.deepEqual(summary.accounts.map((row) => row.balancePaise), [600, 10_400]);
  const statement = C.cashBankStatementSchema.parse(run("statement", [{ account: bankId }]));
  assert.deepEqual(statement.rows.map((row) => row.type), ["opening", "transfer-in"]);
});
