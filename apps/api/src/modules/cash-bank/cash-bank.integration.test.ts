import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";
import { createApiClient, ApiError } from "@pos/api-client";
import { localCommandSchema } from "@pos/contracts";
import { createLegacyTestAccount } from "../auth/test-accounts.ts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;

test("cash & bank: derived balances, reversal rows, entries, owner-only, sync and tenancy", { skip: !databaseUrl }, async (t) => {
  process.env.DATABASE_URL = databaseUrl!;
  process.env.NODE_ENV = "test";
  process.env.AUTH_METHOD = "password";
  process.env.JWT_SECRET ??= "cash-bank-tests-at-least-32-characters";
  const { createApp } = await import("../../app.ts");
  const { closeDb, pool } = await import("../../db/client.ts");
  const { withTenant } = await import("../../db/tenant.ts");
  const { signAccessToken } = await import("../auth/tokens.ts");
  const { devices } = await import("../../db/schema/businesses.ts");
  const { items } = await import("../../db/schema/items.ts");
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDb();
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const client = (token: string) => createApiClient({ baseUrl, tokens: {
    getAccessToken: async () => token, getRefreshToken: async () => null, saveTokens: async () => {}, clearTokens: async () => {},
  } });
  const phone = () => `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
  const account = await createLegacyTestAccount(baseUrl, phone(), "cash bank synthetic password");
  const businessId = uuidv7(), otherBusiness = uuidv7(), device = uuidv7(), itemId = uuidv7();
  const root = client(account.accessToken);
  await root.account.createBusiness({ id: businessId, name: "Cash bank synthetic business", stateCode: 29 });
  await root.account.createBusiness({ id: otherBusiness, name: "Other cash bank business", stateCode: 29 });
  await withTenant(businessId, async (tx) => {
    await tx.insert(devices).values({ id: device, businessId, counterCode: "D1", platform: "windows" });
    await tx.insert(items).values({ id: itemId, businessId, name: "Synthetic pen", hsn: "9608", unit: "PCS" });
  });
  const token = (biz = businessId) => signAccessToken({ sub: account.userId, biz, did: device, role: "owner" });
  const api = client(await token()), outsider = client(await token(otherBusiness));
  const status = (expected: number) => (error: unknown) => error instanceof ApiError && error.status === expected;
  const bank = (await api.bankAccounts.create({ id: uuidv7(), mutationId: uuidv7(), name: "Synthetic bank", details: null, upiId: null,
    openingEntry: { id: uuidv7(), amountPaise: 100_000, asOfDate: "2026-04-01" } })).bankAccount;
  const party = (await api.parties.create({ id: uuidv7(), mutationId: uuidv7(), name: "Synthetic buyer", type: "customer", stateCode: 29 })).party;
  const entry = (value: Record<string, unknown>) => api.cashBank.createEntry({ id: uuidv7(), mutationId: uuidv7(), kind: "add", account: "cash", amountPaise: 100, date: "2026-12-01", ...value } as never);

  await t.test("invoice payments land in their account and cancellation adds a reversal row", async () => {
    const sale = await api.transactions.create({
      id: uuidv7(), mutationId: uuidv7(), partyId: party.id, number: "INV/D1/2627/0001", kind: "sale", date: "2026-12-02",
      supplyType: "intra", dueDate: "2026-12-02", lines: [{ id: uuidv7(), itemId, qtyMilli: 1000, ratePaise: 10_000, gstRateBp: 1800 }],
      payments: [{ amountPaise: 5000, mode: "cash", bankAccountId: null }, { amountPaise: 6800, mode: "upi", bankAccountId: bank.id }],
    } as never);
    let statement = await api.cashBank.statement({ account: bank.id });
    assert.deepEqual(statement.rows.map((row) => [row.type, row.receivedPaise, row.balancePaise]), [["opening", 100_000, 100_000], ["sale", 6800, 106_800]]);
    await api.transactions.cancel(sale.transaction.id, { id: uuidv7(), mutationId: uuidv7(), date: "2026-12-03", reason: "Synthetic cancel" } as never);
    statement = await api.cashBank.statement({ account: bank.id });
    assert.deepEqual(statement.rows.map((row) => [row.type, row.date, row.paidPaise]).slice(1), [["sale", "2026-12-02", 0], ["cancelled", "2026-12-03", 6800]]);
    assert.equal(statement.closingBalancePaise, 100_000);
  });

  await t.test("entries: cash opening once, dated corrections, transfers and append-only rows", async () => {
    await entry({ kind: "cash-opening", amountPaise: 2000, date: "2026-04-01" });
    await assert.rejects(entry({ kind: "cash-opening", amountPaise: 1, date: "2026-04-01" }), status(409));
    await assert.rejects(entry({ kind: "opening-correction", account: bank.id, amountPaise: -500, date: "2026-04-02" }), status(400));
    await entry({ kind: "opening-correction", account: bank.id, amountPaise: -500, date: "2026-04-01" });
    await entry({ kind: "transfer", account: "cash", toAccount: bank.id, amountPaise: 1500, remarks: "Deposit" });
    await assert.rejects(entry({ date: "2099-01-01" }), status(400));
    const request = { id: uuidv7(), mutationId: uuidv7(), kind: "reduce" as const, account: "cash", amountPaise: 200, date: "2026-12-05" };
    const saved = await api.cashBank.createEntry(request);
    assert.deepEqual(await api.cashBank.createEntry(request), saved);
    const summary = await api.cashBank.summary();
    // Cash: 2000 opening + 5000 sale − 5000 reversal − 1500 transfer − 200 reduce.
    assert.deepEqual(summary.accounts.map((row) => [row.account, row.balancePaise]), [["cash", 300], [bank.id, 101_000]]);
    assert.equal(summary.totalPaise, 101_300);
    await assert.rejects(withTenant(businessId, (tx) => tx.execute(`UPDATE cash_bank_entries SET amount_paise = 1 WHERE id = '${saved.entry.id}'` as never)));
  });

  await t.test("owner only, and nothing crosses businesses", async () => {
    const member = await createLegacyTestAccount(baseUrl, phone(), "cash bank member password");
    await pool.query("INSERT INTO memberships(id,user_id,business_id,role) VALUES($1,$2,$3,'staff')", [uuidv7(), member.userId, businessId]);
    const staff = client(await signAccessToken({ sub: member.userId, biz: businessId, did: device, role: "staff" }));
    await assert.rejects(staff.cashBank.summary(), status(403));
    assert.deepEqual((await outsider.cashBank.summary()).accounts.map((row) => [row.account, row.balancePaise]), [["cash", 0]]);
    await assert.rejects(outsider.cashBank.statement({ account: bank.id }), status(400));
    await assert.rejects(outsider.cashBank.createEntry({ id: uuidv7(), mutationId: uuidv7(), kind: "add", account: bank.id, amountPaise: 1, date: "2026-12-01" }), status(409));
  });

  await t.test("offline uploads replay entries and cash-bank-v1 downloads carry them", async () => {
    const id = uuidv7(), mutationId = uuidv7();
    const command = localCommandSchema.parse({ mutationId, operation: "cash-bank.entry", resourceId: id, dependsOn: [],
      payload: { id, mutationId, kind: "add", account: bank.id, toAccount: null, amountPaise: 700, date: "2026-12-06", remarks: "" } });
    assert.equal((await api.sync.push({ commands: [command] })).results[0]?.status, "accepted");
    await assert.rejects(api.sync.startDownload({ requestId: uuidv7(), cursor: null, formatVersion: 1, includeCashBank: true }), status(400));
    const bootstrap = await api.sync.startDownload({ requestId: uuidv7(), cursor: null, formatVersion: 1, includeFinancials: true, includeCashBank: true });
    const rows = (await api.sync.downloadPage(bootstrap.id, 0)).entries;
    assert.ok(rows.some((row) => row.kind === "record" && row.record.entity === "cash-bank-entry" && row.record.recordId === id));
    await entry({});
    const next = await api.sync.startDownload({ requestId: uuidv7(), cursor: bootstrap.id, formatVersion: 1, includeFinancials: true, includeCashBank: true });
    assert.deepEqual(next.datasets, ["cash-bank-entry"]);
  });
});
