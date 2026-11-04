import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";
import {
  bankAccountResponseSchema, bankAccountsResponseSchema, paymentQrResponseSchema,
  invoiceSettingsResponseSchema, defaultInvoiceSettingsValues, MAX_PROFILE_VERSION,
  type CreateBankAccountInput, type BankAccount,
} from "@pos/contracts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
const collection = "/bank-accounts";
const settingsPath = "/businesses/current/invoice-settings";

test("bank accounts, immutable openings and invoice payment references over HTTP with PostgreSQL", { skip: !databaseUrl }, async t => {
  process.env.DATABASE_URL = databaseUrl!;
  process.env.JWT_SECRET ??= "integration-test-secret-at-least-32-characters";
  process.env.NODE_ENV = "test";
  process.env.AUTH_METHOD = "password";
  const { createApp } = await import("../../app.ts");
  const { pool, closeDb } = await import("../../db/client.ts");
  const { withTenant } = await import("../../db/tenant.ts");
  const { businesses } = await import("../../db/schema/businesses.ts");
  const { bankAccounts, bankOpeningEntries } = await import("../../db/schema/bank-accounts.ts");
  const { businessInvoiceSettings } = await import("../../db/schema/invoice-settings.ts");
  const { appliedMutations, syncCounters } = await import("../../db/schema/sync.ts");
  const { eq } = await import("drizzle-orm");
  const { signAccessToken, verifyAccessToken } = await import("../auth/tokens.ts");
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await closeDb();
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  async function call(path: string, token?: string, body?: unknown, method = body === undefined ? "GET" : "PATCH", extraHeaders = {}) {
    const response = await fetch(base + path, {
      method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...extraHeaders },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data: any = await response.json();
    return { status: response.status, data, headers: response.headers };
  }
  async function register() {
    const response = await call("/auth/register", undefined, {
      phone: `+91${randomInt(6_000_000_000, 9_999_999_999)}`, password: "bank accounts integration password",
    }, "POST");
    assert.equal(response.status, 201);
    const claims = await verifyAccessToken(response.data.accessToken);
    assert.ok(claims);
    return { accessToken: response.data.accessToken as string, userId: claims.sub };
  }
  const account = await register();
  const secondOwner = await register();
  const deviceId = uuidv7();
  async function createBusiness() {
    const id = uuidv7();
    const response = await call("/account/businesses", account.accessToken, {
      id, name: "Synthetic bank integration business", stateCode: 29,
    }, "POST");
    assert.equal(response.status, 201);
    return id;
  }
  const a = await createBusiness(); const b = await createBusiness();
  await pool.query("insert into memberships(id,user_id,business_id,role) values($1,$2,$3,'owner')", [uuidv7(), secondOwner.userId, a]);
  const roleUsers = new Map<string, string>();
  const token = async (id: string, role: "owner" | "manager" | "staff" = "owner", user = account.userId) => {
    if (role !== "owner" && user === account.userId) {
      const key = `${id}:${role}`;
      if (!roleUsers.has(key)) {
        const member = await register();
        await pool.query("insert into memberships(id,user_id,business_id,role) values($1,$2,$3,$4)", [uuidv7(), member.userId, id, role]);
        roleUsers.set(key, member.userId);
      }
      user = roleUsers.get(key)!;
    }
    return signAccessToken({ sub: user, biz: id, role, did: deviceId });
  };
  const ownerA = await token(a); const ownerB = await token(b);
  const bankPath = (id: string) => `${collection}/${id}`;
  const metadata = () => ({
    name: "Synthetic merchant account", details: {
      accountNumber: "00001234", accountHolderName: "Example & Sons", ifsc: "TEST0000001",
      bankName: "Example Bank", branchName: "Test Branch",
    }, upiId: "test@upi",
  });
  const createBody = (overrides: Partial<CreateBankAccountInput> = {}): CreateBankAccountInput => ({
    id: uuidv7(), mutationId: uuidv7(), ...metadata(), ...overrides,
  });
  const patchBody = (changes: unknown, baseVersion: number, mutationId = uuidv7()) => ({ mutationId, baseVersion, changes });
  const lifecycleBody = (baseVersion: number, mutationId = uuidv7()) => ({ mutationId, baseVersion });
  async function create(body = createBody(), auth = ownerA) {
    const response = await call(collection, auth, body, "POST");
    assert.equal(response.status, 201, JSON.stringify(response.data));
    return bankAccountResponseSchema.parse(response.data).bankAccount;
  }
  async function get(id: string, auth = ownerA) {
    const response = await call(bankPath(id), auth);
    assert.equal(response.status, 200, JSON.stringify(response.data));
    return bankAccountResponseSchema.parse(response.data).bankAccount;
  }
  async function list(auth = ownerA, suffix = "") {
    const response = await call(collection + suffix, auth);
    assert.equal(response.status, 200);
    return bankAccountsResponseSchema.parse(response.data).bankAccounts;
  }
  async function feed(auth = ownerA) {
    const response = await call("/sync/pull?since=0", auth);
    assert.equal(response.status, 200);
    return response.data.changes as any[];
  }
  async function settings(auth = ownerA) {
    const response = await call(settingsPath, auth);
    assert.equal(response.status, 200);
    return invoiceSettingsResponseSchema.parse(response.data).invoiceSettings;
  }
  async function setSelections(changes: unknown, auth = ownerA) {
    const before = await settings(auth);
    return call(settingsPath, auth, patchBody(changes, before.version));
  }
  async function assertNoMutation(businessId: string, mutationId: string) {
    assert.deepEqual(await withTenant(businessId, tx => tx.select().from(appliedMutations)
      .where(eq(appliedMutations.mutationId, mutationId))), []);
  }
  let originalRequest: CreateBankAccountInput;
  let originalResult: { bankAccount: BankAccount };

  await t.test("tenant tokens are required; empty reads are no-store and do not create state", async () => {
    const body = createBody();
    for (const auth of [undefined, account.accessToken]) {
      const expected = auth ? 403 : 401;
      assert.equal((await call(collection, auth)).status, expected);
      assert.equal((await call(collection, auth, body, "POST")).status, expected);
      assert.equal((await call(bankPath(body.id), auth)).status, expected);
      assert.equal((await call(bankPath(body.id), auth, patchBody({ name: "Changed" }, 1))).status, expected);
      assert.equal((await call(bankPath(body.id) + "/archive", auth, lifecycleBody(1), "POST")).status, expected);
      assert.equal((await call(bankPath(body.id) + "/restore", auth, lifecycleBody(1), "POST")).status, expected);
      assert.equal((await call(bankPath(body.id) + "/payment-qr", auth)).status, expected);
    }
    assert.deepEqual(await list(), []); assert.deepEqual(await list(ownerB), []);
    assert.equal((await call(collection, ownerA)).headers.get("cache-control"), "no-store");
    assert.equal((await feed()).length, 1);
    assert.deepEqual(await withTenant(a, tx => tx.select().from(bankAccounts)), []);
    assert.deepEqual(await withTenant(a, tx => tx.select().from(bankOpeningEntries)), []);
  });
  await t.test("creation persists normalized metadata and one immutable signed opening, with exact sync payloads", async () => {
    originalRequest = createBody({
      name: "  Primary merchant account  ",
      details: { ...metadata().details, ifsc: " test0000001 ", accountNumber: " 00001234 ", accountHolderName: " Example & Sons " },
      upiId: " test@upi ", openingEntry: { id: uuidv7(), amountPaise: -12_345, asOfDate: "2024-02-29" },
    });
    const response = await call(collection, ownerA, originalRequest, "POST");
    assert.equal(response.status, 201); originalResult = bankAccountResponseSchema.parse(response.data);
    const saved = await get(originalRequest.id);
    assert.deepEqual(saved, originalResult.bankAccount);
    assert.equal(saved.businessId, a); assert.equal(saved.version, 1); assert.equal(saved.archivedAt, null);
    assert.equal(saved.updatedByUserId, account.userId); assert.ok(saved.createdAt); assert.ok(saved.updatedAt);
    assert.equal(saved.name, "Primary merchant account");
    assert.equal(saved.details?.accountNumber, "00001234"); assert.equal(saved.details?.ifsc, "TEST0000001");
    assert.equal(saved.details?.accountHolderName, "Example & Sons"); assert.equal(saved.upiId, "test@upi");
    assert.equal(saved.openingEntry?.id, originalRequest.openingEntry!.id);
    assert.equal(saved.openingEntry?.amountPaise, -12_345); assert.equal(saved.openingEntry?.asOfDate, "2024-02-29");
    assert.equal(saved.openingEntry?.bankAccountId, saved.id); assert.equal(saved.openingEntry?.businessId, a);
    assert.equal(saved.openingEntry?.createdByUserId, account.userId);
    assert.equal("balance" in saved, false); assert.equal("balancePaise" in saved, false);
    const events = await feed(); assert.equal(events.length, 3);
    assert.deepEqual(events.slice(1).map(e => [e.entity, e.op, e.version]), [
      ["bank-account", "create", 1], ["bank-opening-entry", "create", 1],
    ]);
    assert.equal(events[1].entityId, saved.id); assert.equal(events[1].deviceId, deviceId);
    assert.deepEqual(events[1].payload, saved); assert.deepEqual(events[2].payload, saved.openingEntry);
    assert.equal(events[2].entityId, saved.openingEntry!.id);
    assert.equal((await call("/businesses/current", ownerA)).data.business.version, 1);
    assert.equal((await settings()).version, 0);
  });
  await t.test("all business roles read, but only owners may mutate bank metadata or lifecycle", async () => {
    for (const role of ["owner", "manager", "staff"] as const) {
      const auth = await token(a, role);
      assert.equal((await list(auth)).length, 1);
      assert.equal((await get(originalRequest.id, auth)).id, originalRequest.id);
      assert.equal((await call(bankPath(originalRequest.id), auth)).headers.get("cache-control"), "no-store");
      assert.equal((await call(bankPath(originalRequest.id) + "/payment-qr", auth)).status, 200);
      if (role === "owner") continue;
      assert.equal((await call(collection, auth, createBody(), "POST")).status, 403);
      assert.equal((await call(bankPath(originalRequest.id), auth, patchBody({ name: "Denied" }, 1))).status, 403);
      assert.equal((await call(bankPath(originalRequest.id) + "/archive", auth, lifecycleBody(1), "POST")).status, 403);
      assert.equal((await call(bankPath(originalRequest.id) + "/restore", auth, lifecycleBody(1), "POST")).status, 403);
    }
    assert.equal((await feed()).length, 3);
  });
  await t.test("metadata edits preserve the original opening and replay returns the original create response", async () => {
    const before = await get(originalRequest.id);
    const request = patchBody({ name: " Renamed merchant account ", upiId: "updated@upi" }, before.version);
    const response = await call(bankPath(before.id), ownerA, request);
    assert.equal(response.status, 200);
    const updated = await get(before.id); assert.equal(updated.version, 2);
    assert.equal(updated.name, "Renamed merchant account"); assert.equal(updated.upiId, "updated@upi");
    assert.deepEqual(updated.details, before.details); assert.deepEqual(updated.openingEntry, before.openingEntry);
    const count = (await feed()).length;
    const reordered = { ...originalRequest, details: Object.fromEntries(Object.entries(originalRequest.details!).reverse()) };
    assert.deepEqual((await call(collection, ownerA, reordered, "POST")).data, originalResult);
    assert.deepEqual((await call(bankPath(before.id), ownerA, request)).data, response.data);
    assert.deepEqual((await call(bankPath(before.id.toUpperCase()), ownerA, request)).data, response.data);
    assert.deepEqual(await get(before.id), updated); assert.equal((await feed()).length, count);
    assert.equal((await call(collection, ownerA, { ...originalRequest, name: "Different request" }, "POST")).status, 409);
    assert.equal((await call(collection, await token(a, "owner", secondOwner.userId), originalRequest, "POST")).status, 409);
    assert.equal((await call(bankPath(before.id), ownerA, patchBody({ name: "Operation collision" }, 2, originalRequest.mutationId))).status, 409);
    assert.equal((await call(bankPath(before.id), ownerA, { ...request, baseVersion: 2 })).status, 409);
    assert.equal((await call("/businesses/current", ownerA, patchBody({ city: "Operation collision" }, 1, originalRequest.mutationId))).status, 409);
    assert.equal((await feed()).length, count);
  });
  await t.test("global account, opening and mutation ID collisions roll back without exposing another tenant", async () => {
    const beforeA = await get(originalRequest.id); const beforeB = await feed(ownerB);
    const collisions = [
      createBody({ mutationId: originalRequest.mutationId }),
      createBody({ id: originalRequest.id }),
      createBody({ openingEntry: { id: originalRequest.openingEntry!.id, amountPaise: 10, asOfDate: "2026-01-01" } }),
    ];
    for (const body of collisions) {
      const response = await call(collection, ownerB, body, "POST");
      assert.equal(response.status, 409); assert.ok(!JSON.stringify(response.data).includes("Example & Sons"));
      assert.ok(!JSON.stringify(response.data).includes("Primary merchant account"));
      await assertNoMutation(b, body.mutationId);
    }
    assert.deepEqual(await list(ownerB), []); assert.deepEqual(await feed(ownerB), beforeB);
    assert.deepEqual(await withTenant(b, tx => tx.select().from(bankOpeningEntries)), []);
    assert.deepEqual(await get(originalRequest.id), beforeA);
    const sameTenantOpeningCollision = createBody({ openingEntry: originalRequest.openingEntry });
    const count = (await feed()).length;
    assert.equal((await call(collection, ownerA, sameTenantOpeningCollision, "POST")).status, 409);
    await assertNoMutation(a, sameTenantOpeningCollision.mutationId);
    assert.equal((await list()).length, 1); assert.equal((await feed()).length, count);
  });
  await t.test("tenant overrides, foreign references and direct writes are isolated by FORCE RLS", async () => {
    const role = (await pool.query("select rolsuper,rolbypassrls from pg_roles where rolname=current_user")).rows[0];
    assert.equal(role.rolsuper, false); assert.equal(role.rolbypassrls, false);
    for (const table of ["bank_accounts", "bank_opening_entries"]) {
      const flags = (await pool.query("select relrowsecurity,relforcerowsecurity from pg_class where oid=$1::regclass", [table])).rows[0];
      assert.equal(flags.relrowsecurity, true); assert.equal(flags.relforcerowsecurity, true);
      await pool.query(`select count(*)::int n from ${table}`).then(
        result => assert.equal(result.rows[0].n, 0),
        (error: { code: string }) => assert.equal(error.code, "22P02"),
      );
    }
    assert.equal((await call(bankPath(originalRequest.id), ownerB)).status, 404);
    assert.equal((await call(bankPath(originalRequest.id) + "/payment-qr", ownerB)).status, 404);
    assert.equal((await call(bankPath(originalRequest.id), ownerB, patchBody({ name: "Foreign" }, 2))).status, 404);
    assert.equal((await call(bankPath(originalRequest.id) + "/archive", ownerB, lifecycleBody(2), "POST")).status, 404);
    assert.equal((await call(`${collection}?businessId=${a}`, ownerB)).status, 400);
    assert.deepEqual((await call(collection, ownerB, undefined, "GET", { "x-business-id": a })).data.bankAccounts, []);
    assert.equal((await call(collection, ownerB, { ...createBody(), businessId: a }, "POST")).status, 400);
    assert.equal((await call(`${bankPath(originalRequest.id)}?businessId=${a}`, ownerB)).status, 400);
    assert.deepEqual(await withTenant(b, tx => tx.select().from(bankAccounts).where(eq(bankAccounts.id, originalRequest.id))), []);
    assert.deepEqual(await withTenant(b, tx => tx.select().from(bankOpeningEntries)), []);
    assert.deepEqual(await withTenant(b, tx => tx.update(bankAccounts).set({ name: "Foreign" })
      .where(eq(bankAccounts.id, originalRequest.id)).returning()), []);
    const [row] = await withTenant(a, tx => tx.select().from(bankAccounts).where(eq(bankAccounts.id, originalRequest.id)));
    assert.ok(row);
    await assert.rejects(withTenant(b, tx => tx.insert(bankAccounts).values({ ...row, id: uuidv7(), businessId: a })),
      (error: any) => (error.cause?.code ?? error.code) === "42501");
  });
  await t.test("opening entries are immutable and cannot reference a foreign tenant's account", async () => {
    const openingId = originalRequest.openingEntry!.id;
    const [opening] = await withTenant(a, tx => tx.select().from(bankOpeningEntries).where(eq(bankOpeningEntries.id, openingId)));
    assert.ok(opening); assert.equal(opening.amountPaise, -12_345);
    await assert.rejects(withTenant(a, tx => tx.update(bankOpeningEntries).set({ amountPaise: 1 }).where(eq(bankOpeningEntries.id, openingId))),
      /append-only/);
    await assert.rejects(withTenant(a, tx => tx.delete(bankOpeningEntries).where(eq(bankOpeningEntries.id, openingId))), /append-only/);
    await assert.rejects(withTenant(b, tx => tx.insert(bankOpeningEntries).values({ ...opening, id: uuidv7(), businessId: b })),
      (error: any) => (error.cause?.code ?? error.code) === "23503");
    assert.deepEqual((await get(originalRequest.id)).openingEntry, originalResult.bankAccount.openingEntry);
  });
  await t.test("minimal accounts, archive and restore preserve opening history and publish versioned tombstones", async () => {
    const bank = await create(createBody({ name: "Name only", details: null, upiId: null }));
    assert.equal(bank.details, null); assert.equal(bank.upiId, null); assert.equal(bank.openingEntry, null);
    assert.equal((await call(bankPath(bank.id) + "/payment-qr", ownerA)).status, 400);
    const request = lifecycleBody(1);
    const archived = await call(bankPath(bank.id) + "/archive", ownerA, request, "POST");
    assert.equal(archived.status, 200);
    const record = await get(bank.id); assert.equal(record.version, 2); assert.ok(record.archivedAt);
    assert.ok(!(await list()).some(row => row.id === bank.id));
    assert.ok((await list(ownerA, "?includeArchived=true")).some(row => row.id === bank.id));
    assert.equal((await call(bankPath(bank.id) + "/payment-qr", ownerA)).status, 404);
    assert.equal((await call(bankPath(bank.id), ownerA, patchBody({ name: "Archived edit" }, 2))).status, 409);
    assert.equal((await call(bankPath(bank.id) + "/archive", ownerA, lifecycleBody(2), "POST")).status, 409);
    const count = (await feed()).length;
    assert.deepEqual((await call(bankPath(bank.id) + "/archive", ownerA, request, "POST")).data, archived.data);
    assert.equal((await feed()).length, count);
    const restored = await call(bankPath(bank.id) + "/restore", ownerA, lifecycleBody(2), "POST");
    assert.equal(restored.status, 200); assert.equal(restored.data.bankAccount.version, 3); assert.equal(restored.data.bankAccount.archivedAt, null);
    assert.equal((await call(bankPath(bank.id) + "/restore", ownerA, lifecycleBody(3), "POST")).status, 409);
    assert.ok((await list()).some(row => row.id === bank.id));
    const events = (await feed()).filter(e => e.entity === "bank-account" && e.entityId === bank.id);
    assert.deepEqual(events.map(e => [e.op, e.version]), [["create", 1], ["update", 2], ["update", 3]]);
    assert.equal(events[1].payload.archivedAt, record.archivedAt); assert.equal(events[2].payload.archivedAt, null);
  });
  await t.test("payment QR payload uses the current account identity, encodes its text and makes no payment claim", async () => {
    const saved = await get(originalRequest.id);
    const response = await call(bankPath(saved.id) + "/payment-qr", ownerA);
    assert.equal(response.status, 200); assert.equal(response.headers.get("cache-control"), "no-store");
    const qr = paymentQrResponseSchema.parse(response.data).paymentQr;
    assert.equal(qr.bankAccountId, saved.id); assert.equal(qr.accountVersion, saved.version);
    assert.equal(qr.upiId, saved.upiId); assert.equal(qr.verification, "unverified");
    const uri = new URL(qr.upiUri);
    assert.equal(uri.protocol, "upi:"); assert.equal(uri.hostname, "pay");
    assert.equal(uri.searchParams.get("pa"), saved.upiId); assert.equal(uri.searchParams.get("pn"), qr.payeeName);
    assert.equal(uri.searchParams.get("cu"), "INR"); assert.equal(uri.searchParams.has("am"), false);
    assert.ok(qr.svg.startsWith("<svg")); assert.ok(qr.svg.includes("</svg>"));
    assert.ok(!/<script|<image|href\s*=/i.test(qr.svg));
    const count = (await feed()).length;
    assert.deepEqual((await call(bankPath(saved.id) + "/payment-qr", ownerA)).data, response.data);
    assert.equal((await feed()).length, count); // QR reads do not record payments or mutate state.
  });
  await t.test("bank display and QR selectors validate eligibility independently and block destructive account changes", async () => {
    const display = await create(createBody({ name: "Printed bank", upiId: null }));
    const qrOnly = await create(createBody({ name: "UPI only", details: null }));
    const before = await settings();
    const selected = await setSelections({ bankAccountId: display.id, paymentQrBankAccountId: qrOnly.id });
    assert.equal(selected.status, 200);
    const saved = await settings(); assert.equal(saved.version, before.version + 1);
    assert.equal(saved.bankAccountId, display.id); assert.equal(saved.paymentQrBankAccountId, qrOnly.id);
    assert.deepEqual(saved.values, before.values);
    const count = (await feed()).length;
    for (const bank of [display, qrOnly]) {
      assert.equal((await call(bankPath(bank.id) + "/archive", ownerA, lifecycleBody(bank.version), "POST")).status, 409);
    }
    assert.equal((await call(bankPath(display.id), ownerA, patchBody({ details: null }, display.version))).status, 409);
    assert.equal((await call(bankPath(qrOnly.id), ownerA, patchBody({ upiId: null }, qrOnly.version))).status, 409);
    assert.deepEqual(await settings(), saved); assert.equal((await feed()).length, count);
    assert.equal((await call(bankPath(qrOnly.id) + "/payment-qr", ownerA)).status, 200);
    const clear = await setSelections({ bankAccountId: null, paymentQrBankAccountId: null });
    assert.equal(clear.status, 200);
    assert.equal((await call(bankPath(display.id), ownerA, patchBody({ details: null }, display.version))).status, 200);
    assert.equal((await call(bankPath(qrOnly.id), ownerA, patchBody({ upiId: null }, qrOnly.version))).status, 200);
    assert.equal((await call(bankPath(display.id) + "/archive", ownerA, lifecycleBody(display.version + 1), "POST")).status, 200);
    assert.equal((await call(bankPath(qrOnly.id) + "/archive", ownerA, lifecycleBody(qrOnly.version + 1), "POST")).status, 200);
    assert.equal((await call("/businesses/current", ownerA)).data.business.version, 1);
  });
  await t.test("invalid, foreign and archived invoice references reject without changing settings or reserving mutations", async () => {
    const local = await create(createBody({ details: null, upiId: null }));
    const archived = await create();
    assert.equal((await call(bankPath(archived.id) + "/archive", ownerA, lifecycleBody(1), "POST")).status, 200);
    const foreign = await create(createBody(), ownerB);
    const before = await settings(); const count = (await feed()).length;
    for (const changes of [
      { bankAccountId: local.id }, { paymentQrBankAccountId: local.id },
      { bankAccountId: foreign.id }, { paymentQrBankAccountId: foreign.id },
      { bankAccountId: archived.id }, { paymentQrBankAccountId: archived.id },
      { bankAccountId: uuidv7() }, { paymentQrBankAccountId: uuidv7() },
    ]) {
      const request = patchBody(changes, before.version);
      assert.equal((await call(settingsPath, ownerA, request)).status, 400, JSON.stringify(changes));
      await assertNoMutation(a, request.mutationId);
    }
    assert.deepEqual(await settings(), before); assert.equal((await feed()).length, count);
    const id = await createBusiness();
    await assert.rejects(withTenant(id, tx => tx.insert(businessInvoiceSettings).values({
      businessId: id, values: defaultInvoiceSettingsValues(), version: 1, updatedAt: new Date(), updatedByUserId: account.userId,
      bankAccountId: foreign.id, paymentQrBankAccountId: null,
    })), (error: any) => (error.cause?.code ?? error.code) === "23503");
    await assert.rejects(withTenant(id, tx => tx.insert(businessInvoiceSettings).values({
      businessId: id, values: defaultInvoiceSettingsValues(), version: 1, updatedAt: new Date(), updatedByUserId: account.userId,
      bankAccountId: null, paymentQrBankAccountId: foreign.id,
    })), (error: any) => (error.cause?.code ?? error.code) === "23503");
  });
  await t.test("concurrent creates, edits and original-response retries do not duplicate accounts or openings", async () => {
    const id = await createBusiness(); const auth = await token(id);
    const body = createBody({ openingEntry: { id: uuidv7(), amountPaise: 10, asOfDate: "2026-01-01" } });
    const first = await Promise.all([call(collection, auth, body, "POST"), call(collection, auth, body, "POST")]);
    assert.deepEqual(first.map(r => r.status), [201, 201]); assert.deepEqual(first[0]!.data, first[1]!.data);
    assert.equal((await list(auth)).length, 1); assert.equal((await feed(auth)).length, 3);
    const edits = await Promise.all([
      call(bankPath(body.id), auth, patchBody({ name: "Concurrent A" }, 1)),
      call(bankPath(body.id), auth, patchBody({ name: "Concurrent B" }, 1)),
    ]);
    assert.deepEqual(edits.map(r => r.status).sort(), [200, 409]); assert.equal((await get(body.id, auth)).version, 2);
    const retry = patchBody({ name: "Same mutation retry" }, 2);
    const responses = await Promise.all([call(bankPath(body.id), auth, retry), call(bankPath(body.id), auth, retry)]);
    assert.deepEqual(responses.map(r => r.status), [200, 200]); assert.deepEqual(responses[0]!.data, responses[1]!.data);
    assert.equal((await get(body.id, auth)).version, 3); assert.equal((await feed(auth)).length, 5);
    assert.equal((await withTenant(id, tx => tx.select().from(bankOpeningEntries))).length, 1);
  });
  await t.test("selection races with archive and removing UPI preserve a valid final reference", async () => {
    for (const mode of ["archive", "upi"] as const) {
      const id = await createBusiness(); const auth = await token(id); const bank = await create(createBody(), auth);
      const select = patchBody({ paymentQrBankAccountId: bank.id }, 0);
      const responses = await Promise.all([
        call(settingsPath, auth, select),
        mode === "archive"
          ? call(bankPath(bank.id) + "/archive", auth, lifecycleBody(1), "POST")
          : call(bankPath(bank.id), auth, patchBody({ upiId: null }, 1)),
      ]);
      assert.equal(responses.filter(r => r.status === 200).length, 1);
      assert.ok([400, 409].includes(responses.find(r => r.status !== 200)!.status));
      const finalSettings = await settings(auth); const finalBank = await get(bank.id, auth);
      if (finalSettings.paymentQrBankAccountId !== null) {
        assert.equal(finalSettings.paymentQrBankAccountId, bank.id);
        assert.equal(finalBank.archivedAt, null); assert.ok(finalBank.upiId);
      } else if (mode === "archive") assert.ok(finalBank.archivedAt);
      else assert.equal(finalBank.upiId, null);
      assert.equal((await feed(auth)).length, 3); // Business, bank creation, exactly one successful contender.
    }
  });
  await t.test("malformed metadata, unsafe money, dates and mutable-opening patches leave state untouched", async () => {
    const before = await get(originalRequest.id); const count = (await feed()).length;
    const valid = createBody(); const opening = { id: uuidv7(), amountPaise: 10, asOfDate: "2026-01-01" };
    const invalid: unknown[] = [
      { ...valid, name: " " }, { ...valid, name: "x".repeat(41) }, { ...valid, id: "not-a-uuid" },
      { ...valid, details: {} }, { ...valid, details: { ...metadata().details, accountNumber: "12x" } },
      { ...valid, details: { ...metadata().details, ifsc: "INVALID" } },
      { ...valid, details: { ...metadata().details, confirmAccountNumber: "00001234" } },
      { ...valid, upiId: "invalid" }, { ...valid, openingBalancePaise: 10 }, { ...valid, balancePaise: 10 },
      { ...valid, openingEntry: { ...opening, amountPaise: 0.1 } },
      { ...valid, openingEntry: { ...opening, amountPaise: Number.MAX_SAFE_INTEGER + 1 } },
      { ...valid, openingEntry: { ...opening, amountPaise: "100" } },
      { ...valid, openingEntry: { ...opening, asOfDate: "2025-02-29" } },
      { ...valid, openingEntry: { ...opening, asOfDate: "2026-13-01" } },
      { ...valid, openingEntry: { ...opening, asOfDate: "0000-01-01" } },
      { ...valid, openingEntry: { ...opening, asOfDate: "2026-01-01T00:00:00Z" } },
      { ...valid, openingEntry: { ...opening, currency: "USD" } },
      { ...valid, openingEntry: { ...opening, businessId: b } },
    ];
    for (const body of invalid) assert.equal((await call(collection, ownerA, body, "POST")).status, 400, JSON.stringify(body));
    for (const changes of [{}, { openingEntry: opening }, { openingBalancePaise: 20 }, { balancePaise: 20 },
      { businessId: b }, { id: uuidv7() }, { archivedAt: new Date().toISOString() }, { details: {} }]) {
      const request = patchBody(changes, before.version);
      assert.equal((await call(bankPath(before.id), ownerA, request)).status, 400);
      await assertNoMutation(a, request.mutationId);
    }
    assert.equal((await call(bankPath(before.id), ownerA, patchBody({ name: "Stale" }, 1))).status, 409);
    assert.equal((await call(`${collection}?includeArchived=invalid`, ownerA)).status, 400);
    assert.equal((await call(`${collection}/not-a-uuid`, ownerA)).status, 400);
    assert.deepEqual(await get(before.id), before); assert.equal((await feed()).length, count);
    await assertNoMutation(a, valid.mutationId);
  });
  await t.test("zero and signed safe-integer opening extremes round-trip exactly without a balance column", async () => {
    for (const amountPaise of [0, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER]) {
      const bank = await create(createBody({ openingEntry: { id: uuidv7(), amountPaise, asOfDate: "9999-12-31" } }));
      assert.equal(bank.openingEntry!.amountPaise, amountPaise);
      assert.equal((await get(bank.id)).openingEntry!.amountPaise, amountPaise);
      assert.equal(bank.openingEntry!.asOfDate, "9999-12-31");
      assert.equal("balancePaise" in bank, false);
    }
  });
  await t.test("failed sync append rolls back account, opening, replay and feed; the same request safely retries", async () => {
    const id = await createBusiness(); const auth = await token(id);
    const body = createBody({ openingEntry: { id: uuidv7(), amountPaise: -5, asOfDate: "2026-01-01" } });
    const count = (await feed(auth)).length;
    const [counter] = await withTenant(id, tx => tx.delete(syncCounters).where(eq(syncCounters.businessId, id)).returning());
    assert.ok(counter);
    try {
      const response = await call(collection, auth, body, "POST");
      assert.equal(response.status, 500); assert.equal(response.data.error.code, "internal_error");
      assert.deepEqual(await list(auth), []); assert.equal((await feed(auth)).length, count);
      assert.deepEqual(await withTenant(id, tx => tx.select().from(bankAccounts)), []);
      assert.deepEqual(await withTenant(id, tx => tx.select().from(bankOpeningEntries)), []);
      await assertNoMutation(id, body.mutationId);
    } finally { await withTenant(id, tx => tx.insert(syncCounters).values(counter)); }
    assert.equal((await call(collection, auth, body, "POST")).status, 201);
    assert.equal((await feed(auth)).length, count + 2);
  });
  await t.test("deleted businesses deny reads, writes and old mutation replays", async () => {
    const id = await createBusiness(); const auth = await token(id); const request = createBody();
    const bank = await create(request, auth); const count = (await feed(auth)).length;
    await withTenant(id, tx => tx.update(businesses).set({ deletedAt: new Date() }).where(eq(businesses.id, id)));
    assert.equal((await call(collection, auth)).status, 404);
    assert.equal((await call(bankPath(bank.id), auth)).status, 404);
    assert.equal((await call(bankPath(bank.id) + "/payment-qr", auth)).status, 404);
    assert.equal((await call(collection, auth, request, "POST")).status, 404);
    assert.equal((await call(bankPath(bank.id), auth, patchBody({ name: "Denied" }, 1))).status, 404);
    assert.equal((await call(bankPath(bank.id) + "/archive", auth, lifecycleBody(1), "POST")).status, 404);
    assert.equal((await call(bankPath(bank.id) + "/restore", auth, lifecycleBody(1), "POST")).status, 404);
    assert.equal((await feed(auth)).length, count);
  });
  await t.test("versions above smallint remain valid and cannot overflow the public ceiling", async () => {
    const bank = await create();
    await withTenant(a, tx => tx.update(bankAccounts).set({ version: 40_000 }).where(eq(bankAccounts.id, bank.id)));
    const wide = await call(bankPath(bank.id), ownerA, patchBody({ name: "Wide version" }, 40_000));
    assert.equal(wide.status, 200); assert.equal(wide.data.bankAccount.version, 40_001);
    await withTenant(a, tx => tx.update(bankAccounts).set({ version: MAX_PROFILE_VERSION - 1 }).where(eq(bankAccounts.id, bank.id)));
    const last = await call(bankPath(bank.id) + "/archive", ownerA, lifecycleBody(MAX_PROFILE_VERSION - 1), "POST");
    assert.equal(last.status, 200); assert.equal(last.data.bankAccount.version, MAX_PROFILE_VERSION);
    const count = (await feed()).length;
    assert.equal((await call(bankPath(bank.id) + "/restore", ownerA, lifecycleBody(MAX_PROFILE_VERSION), "POST")).status, 400);
    assert.equal((await call(bankPath(bank.id) + "/restore", ownerA, lifecycleBody(MAX_PROFILE_VERSION - 1), "POST")).status, 409);
    assert.equal((await feed()).length, count);
  });
  await t.test("OpenAPI registers bank reads, mutations and payment QR using strict shared bodies", async () => {
    const response = await call("/openapi.json"); assert.equal(response.status, 200);
    const paths = response.data.paths;
    for (const [path, method] of [
      [collection, "get"], [collection, "post"], [`${collection}/{id}`, "get"], [`${collection}/{id}`, "patch"],
      [`${collection}/{id}/archive`, "post"], [`${collection}/{id}/restore`, "post"], [`${collection}/{id}/payment-qr`, "get"],
    ]) assert.ok(paths[path!]?.[method!], `${method} ${path}`);
    for (const [path, method] of [[collection, "post"], [`${collection}/{id}`, "patch"], [`${collection}/{id}/archive`, "post"], [`${collection}/{id}/restore`, "post"]]) {
      assert.equal(paths[path!][method!].requestBody.content["application/json"].schema.additionalProperties, false);
    }
  });
  await t.test("the portable client consumes real bank lifecycle, openings, selections, QR and sync responses", async () => {
    const id = await createBusiness(); const auth = await token(id);
    const { createApiClient } = await import("@pos/api-client");
    const client = createApiClient({ baseUrl: base, tokens: {
      getAccessToken: async () => auth, getRefreshToken: async () => null,
      saveTokens: async () => {}, clearTokens: async () => {},
    } });
    assert.deepEqual((await client.bankAccounts.list()).bankAccounts, []);
    const created = (await client.bankAccounts.create(createBody({
      openingEntry: { id: uuidv7(), amountPaise: 123, asOfDate: "2026-01-01" },
    }))).bankAccount;
    assert.deepEqual((await client.bankAccounts.get(created.id)).bankAccount, created);
    assert.equal((await client.bankAccounts.paymentQr(created.id)).paymentQr.bankAccountId, created.id);
    await client.invoiceSettings.patch({ mutationId: uuidv7(), baseVersion: 0,
      changes: { bankAccountId: created.id, paymentQrBankAccountId: created.id } });
    const selected = (await client.invoiceSettings.current()).invoiceSettings;
    assert.equal(selected.bankAccountId, created.id); assert.equal(selected.paymentQrBankAccountId, created.id);
    await client.invoiceSettings.patch({ mutationId: uuidv7(), baseVersion: selected.version,
      changes: { bankAccountId: null, paymentQrBankAccountId: null } });
    const archived = (await client.bankAccounts.archive(created.id, lifecycleBody(1))).bankAccount;
    assert.ok(archived.archivedAt); assert.equal((await client.bankAccounts.list()).bankAccounts.length, 0);
    assert.equal((await client.bankAccounts.list({ includeArchived: "true" })).bankAccounts.length, 1);
    const restored = (await client.bankAccounts.restore(created.id, lifecycleBody(2))).bankAccount;
    assert.equal(restored.archivedAt, null);
    const patched = (await client.bankAccounts.patch(created.id, { mutationId: uuidv7(), baseVersion: 3, changes: { name: "Client updated bank" } })).bankAccount;
    assert.equal(patched.version, 4); assert.deepEqual(patched.openingEntry, created.openingEntry);
    const events = (await client.sync.pull()).changes;
    assert.deepEqual(events.filter(e => e.entity === "bank-account").map(e => e.version), [1, 2, 3, 4]);
    assert.equal(events.filter(e => e.entity === "bank-opening-entry").length, 1);
    assert.deepEqual(events.filter(e => e.entity === "invoice-settings").map(e => e.version), [1, 2]);
  });
});
