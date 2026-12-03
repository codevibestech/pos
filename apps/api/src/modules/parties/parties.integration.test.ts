import { createLegacyTestAccount } from "../auth/test-accounts.ts";
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { ApiError, createApiClient, type TokenStorage } from "@pos/api-client";
import { apiRoutes, openApiPath, type CreatePartyInput, type PartyProfile } from "@pos/contracts";
import { and, eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;

test("Parties over HTTP and PostgreSQL", { skip: !databaseUrl }, async t => {
  process.env.DATABASE_URL = databaseUrl!;
  process.env.JWT_SECRET ??= "parties-integration-test-secret-at-least-32-characters";
  process.env.NODE_ENV = "test";
  process.env.AUTH_METHOD = "password";
  const { createApp } = await import("../../app.ts");
  const { pool, closeDb } = await import("../../db/client.ts");
  const { withTenant } = await import("../../db/tenant.ts");
  const { parties, partyDefinitions, partyOpeningEntries } = await import("../../db/schema/parties.ts");
  const { ledgerEntries } = await import("../../db/schema/ledger.ts");
  const { appliedMutations } = await import("../../db/schema/sync.ts");
  const { signAccessToken } = await import("../auth/tokens.ts");
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await closeDb();
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  function client(accessToken: string | null = null) {
    const tokens: TokenStorage = {
      getAccessToken: async () => accessToken, getRefreshToken: async () => null,
      saveTokens: async () => {}, clearTokens: async () => {},
    };
    return createApiClient({ baseUrl, tokens });
  }
  async function register() {
    const session = await createLegacyTestAccount(baseUrl, `+91${randomInt(6_000_000_000, 9_999_999_999)}`, "party integration test password");
    return { id: session.userId, api: client(session.accessToken) };
  }
  const account = await register();
  const staff = await register();
  const secondOwner = await register();
  const a = uuidv7();
  const b = uuidv7();
  for (const id of [a, b]) await account.api.account.createBusiness({ id, name: "Synthetic parties test", stateCode: 29 });
  await pool.query("insert into memberships(id,user_id,business_id,role) values($1,$2,$3,'staff'),($4,$5,$3,'owner')",
    [uuidv7(), staff.id, a, uuidv7(), secondOwner.id]);
  const owner = client(await signAccessToken({ sub: account.id, biz: a, role: "owner", did: null }));
  const otherOwner = client(await signAccessToken({ sub: secondOwner.id, biz: a, role: "owner", did: null }));
  const outsider = client(await signAccessToken({ sub: account.id, biz: b, role: "owner", did: null }));
  const member = client(await signAccessToken({ sub: staff.id, biz: a, role: "staff", did: null }));

  const input = (name: string, overrides: Partial<CreatePartyInput> = {}): CreatePartyInput => ({
    id: uuidv7(), mutationId: uuidv7(), name, ...overrides,
  });
  const definitionInput = (name: string) => ({ id: uuidv7(), mutationId: uuidv7(), name });
  const mutation = (baseVersion: number) => ({ baseVersion, mutationId: uuidv7() });
  const status = (expected: number) => (error: unknown) => error instanceof ApiError && error.status === expected;
  const raw = async (path: string, access: string, method: string, value?: unknown) => fetch(baseUrl + path, {
    method, headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
    ...(value === undefined ? {} : { body: JSON.stringify(value) }),
  });
  const ownerToken = await signAccessToken({ sub: account.id, biz: a, role: "owner", did: null });

  await t.test("HTTP routes and Swagger expose all Parties operations", async () => {
    await assert.rejects(client().parties.list(), status(401));
    await assert.rejects(account.api.parties.list(), status(403));
    const response = await fetch(baseUrl + "/openapi.json");
    assert.equal(response.status, 200);
    const spec = await response.json() as { paths: Record<string, Record<string, unknown>> };
    function assertOperations(path: string, methods: readonly string[]) {
      for (const method of methods) assert.ok(spec.paths[path]?.[method], `${method} ${path}`);
    }
    for (const [key, methods] of [
      ["collection", ["get", "post"]],
      ["byId", ["get", "patch"]],
      ["archive", ["post"]],
      ["restore", ["post"]],
      ["bankDetails", ["get", "patch"]],
    ] as const) assertOperations(openApiPath(apiRoutes.parties, key), methods);
    for (const paths of [apiRoutes.partyCategories, apiRoutes.partyCustomFields]) {
      for (const [key, methods] of [
        ["collection", ["get", "post"]],
        ["byId", ["patch"]],
        ["archive", ["post"]],
        ["restore", ["post"]],
      ] as const) assertOperations(openApiPath(paths, key), methods);
    }
    const list = await raw("/parties", ownerToken, "GET");
    assert.equal(list.headers.get("cache-control"), "no-store");
    assert.deepEqual(await list.json(), { parties: [], totalCount: 0, page: 1, perPage: 25 });
  });

  await t.test("shared client creates and searches parties, preserving legacy rows and literal search", async () => {
    const legacyId = uuidv7();
    await withTenant(a, tx => tx.insert(parties).values({ id: legacyId, businessId: a, name: "Legacy Party", phone: "legacy-123", address: "Old street" }));
    const legacy = (await owner.parties.get(legacyId)).party;
    assert.equal(legacy.phone, "legacy-123");
    assert.equal(legacy.address, "Old street");
    assert.equal(legacy.type, "customer");
    assert.equal(legacy.openingEntry, null);

    const first = (await owner.parties.create(input("  Alpha % Party  ", { phone: "9990000000", type: "supplier" }))).party;
    const second = (await owner.parties.create(input("alpha Z Party", { phone: first.phone }))).party;
    assert.equal(first.name, "Alpha % Party");
    assert.equal(first.creditPeriodDays, 30);
    assert.equal(first.creditLimitPaise, null);
    const literal = await owner.parties.list({ search: "%", type: "supplier" });
    assert.deepEqual(literal.parties.map(row => row.id), [first.id]);
    const page = await owner.parties.list({ search: "999000", perPage: 1, page: 2, sortOrder: "desc" });
    assert.equal(page.totalCount, 2);
    assert.deepEqual(page.parties.map(row => row.id), [first.id]);
    assert.deepEqual((await owner.parties.list({ search: "999000", perPage: 1 })).parties.map(row => row.id), [first.id]);
    assert.equal((await outsider.parties.list()).totalCount, 0);
    assert.equal((await member.parties.get(second.id)).party.id, second.id);
    await assert.rejects(member.parties.create(input("Forbidden")), status(403));
    await assert.rejects(outsider.parties.get(first.id), status(404));
    await assert.rejects(outsider.parties.patch(first.id, { ...mutation(1), changes: { name: "Cross tenant" } }), status(404));
    assert.equal((await raw("/parties?page=1&page=2", ownerToken, "GET")).status, 400);
  });

  await t.test("categories and stable custom fields enforce assignment scope and lifecycle", async () => {
    const category = (await owner.parties.categories.create(definitionInput("Retail"))).definition;
    const field = (await owner.parties.customFields.create(definitionInput("Reference"))).definition;
    await assert.rejects(owner.parties.categories.create(definitionInput("  RETAIL  ")), status(409));
    await assert.rejects(owner.parties.create(input("Wrong definition kind", { categoryId: field.id })), status(400));
    await assert.rejects(outsider.parties.create(input("Foreign category", { categoryId: category.id })), status(400));
    const party = (await owner.parties.create(input("Assigned party", {
      categoryId: category.id, customValues: [{ fieldId: field.id, value: "kept" }],
    }))).party;
    assert.deepEqual((await owner.parties.list({ categoryId: category.id })).parties.map(row => row.id), [party.id]);
    assert.equal((await owner.parties.categories.list()).definitions[0]?.partyCount, 1);
    await assert.rejects(owner.parties.categories.archive(category.id, mutation(category.version)), status(409));
    const renamed = (await owner.parties.customFields.rename(field.id, { ...mutation(field.version), name: "New label" })).definition;
    assert.equal(renamed.id, field.id);
    assert.deepEqual((await owner.parties.get(party.id)).party.customValues, party.customValues);
    const archivedField = (await owner.parties.customFields.archive(field.id, mutation(renamed.version))).definition;
    assert.deepEqual((await owner.parties.customFields.list()).definitions, []);
    assert.equal((await owner.parties.customFields.list({ includeArchived: "true" })).definitions[0]?.id, field.id);
    await assert.rejects(owner.parties.patch(party.id, { ...mutation(party.version), changes: { customValues: [{ fieldId: field.id, value: "modified" }] } }), status(400));
    assert.equal((await owner.parties.customFields.restore(field.id, mutation(archivedField.version))).definition.archivedAt, null);

    const archived = (await owner.parties.archive(party.id, mutation(party.version))).party;
    assert.ok(archived.archivedAt);
    assert.equal((await owner.parties.categories.list()).definitions[0]?.partyCount, 0);
    assert.equal((await owner.parties.list({ categoryId: category.id })).totalCount, 0);
    const archivedCategory = (await owner.parties.categories.archive(category.id, mutation(category.version))).definition;
    const restored = (await owner.parties.restore(party.id, mutation(archived.version))).party;
    assert.equal(restored.categoryId, null);
    assert.equal(restored.archivedAt, null);
    await owner.parties.categories.restore(category.id, mutation(archivedCategory.version));
  });

  await t.test("shipping replacement validates defaults and preserves identity through edits and removal", async () => {
    const a = { id: uuidv7(), name: "Warehouse A", address: "Synthetic street A", stateCode: 29, city: null, pincode: null };
    const b = { ...a, id: uuidv7(), name: "Warehouse B", address: "Synthetic street B" };
    const party = (await owner.parties.create(input("Shipping party", { shipping: { addresses: [a, b], defaultAddressId: a.id } }))).party;
    const invalid = { ...mutation(party.version), changes: { shipping: { addresses: [b], defaultAddressId: a.id } } };
    assert.equal((await raw(`/parties/${party.id}`, ownerToken, "PATCH", invalid)).status, 400);
    const changes = { shipping: { addresses: [{ ...b, address: "Edited address" }], defaultAddressId: b.id }, creditPeriodDays: 14, creditLimitPaise: 0 };
    const changed = (await owner.parties.patch(party.id, { ...mutation(party.version), changes })).party;
    assert.deepEqual(changed.shipping, changes.shipping);
    assert.equal(changed.creditLimitPaise, 0);
    assert.deepEqual((await owner.parties.get(party.id)).party, changed);
  });

  await t.test("Save & New uses separate party IDs and explicit clears preserve omitted fields", async () => {
    const field = (await owner.parties.customFields.create(definitionInput("Save and new reference"))).definition;
    const category = (await owner.parties.categories.create(definitionInput("Save and new category"))).definition;
    const firstInput = input("Save and new fixture", {
      phone: "9990000001",
      email: "qa@example.test",
      address: "Original street",
      categoryId: category.id,
      customValues: [{ fieldId: field.id, value: "Keep until cleared" }],
    });
    const first = (await owner.parties.create(firstInput)).party;
    assert.deepEqual(await owner.parties.create(firstInput), { party: first });
    const second = (await owner.parties.create(input(first.name, { phone: first.phone }))).party;
    assert.notEqual(second.id, first.id);

    const patched = (await owner.parties.patch(first.id, {
      ...mutation(first.version),
      changes: { email: null, categoryId: null, customValues: [] },
    })).party;
    assert.equal(patched.email, null);
    assert.equal(patched.categoryId, null);
    assert.deepEqual(patched.customValues, []);
    assert.equal(patched.address, first.address);
    assert.equal(patched.phone, first.phone);
    assert.deepEqual((await owner.parties.get(second.id)).party, second);
  });

  await t.test("bank account metadata is owner-only and absent from profile, replay and sync payloads", async () => {
    const party = (await owner.parties.create(input("Bank metadata party"))).party;
    const accountNumber = "000123456789";
    const details = { accountNumber, confirmAccountNumber: accountNumber, ifsc: "test0000001", bankName: "Example Bank" };
    const request = { ...mutation(party.version), details };
    const path = `/parties/${party.id}/bank-details`;
    assert.equal((await raw(path, ownerToken, "PATCH", { ...request, details: { ...details, confirmAccountNumber: "000123456780" } })).status, 400);
    const set = await owner.parties.setBankDetails(party.id, request);
    assert.deepEqual(set, { partyId: party.id, version: 2, hasBankDetails: true });
    assert.deepEqual(await owner.parties.setBankDetails(party.id, request), set);
    const stored = await owner.parties.bankDetails(party.id);
    assert.equal(stored.details?.accountNumber, accountNumber);
    assert.equal(stored.details?.ifsc, "TEST0000001");
    await assert.rejects(member.parties.bankDetails(party.id), status(403));
    await assert.rejects(member.parties.setBankDetails(party.id, { ...mutation(2), details: null }), status(403));
    await assert.rejects(outsider.parties.bankDetails(party.id), status(404));
    const [replay] = await withTenant(a, tx => tx.select().from(appliedMutations).where(eq(appliedMutations.mutationId, request.mutationId)));
    for (const value of [await member.parties.get(party.id), await member.sync.pull(), replay]) {
      assert.ok(!JSON.stringify(value).includes(accountNumber));
    }
    await owner.parties.setBankDetails(party.id, { ...mutation(2), details: null });
    assert.deepEqual(await owner.parties.bankDetails(party.id), { partyId: party.id, version: 3, details: null });
  });

  await t.test("actor-bound replay, concurrent versions and opening collision are atomic", async () => {
    const openingEntry = { id: uuidv7(), amountPaise: -12345, asOfDate: "2024-02-29" };
    const request = input("Opening party", { openingEntry });
    const created = await owner.parties.create(request);
    assert.equal(created.party.openingEntry?.amountPaise, -12345);
    assert.equal(created.party.openingEntry?.createdByUserId, account.id);
    const feed = await owner.sync.pull();
    assert.deepEqual(await owner.parties.create(request), created);
    assert.deepEqual(await owner.sync.pull(), feed);
    await assert.rejects(otherOwner.parties.create(request), status(409));
    await assert.rejects(owner.parties.create({ ...request, name: "Different request" }), status(409));
    const collision = input("Opening ID collision", { openingEntry });
    await assert.rejects(owner.parties.create(collision), status(409));
    await assert.rejects(owner.parties.get(collision.id), status(404));
    assert.deepEqual(await owner.sync.pull(), feed);
    await assert.rejects(owner.parties.archive(created.party.id, mutation(1)), status(409));
    assert.equal((await raw(`/parties/${created.party.id}`, ownerToken, "PATCH", { ...mutation(1), changes: { openingEntry: null } })).status, 400);
    const results = await Promise.allSettled(["Edited A", "Edited B"].map(name =>
      owner.parties.patch(created.party.id, { ...mutation(1), changes: { name } })));
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    const failure = results.find(result => result.status === "rejected");
    assert.ok(failure && status(409)(failure.reason));
    const saved = (await owner.parties.get(created.party.id)).party;
    assert.equal(saved.version, 2);
    assert.deepEqual(saved.openingEntry, created.party.openingEntry);
    assert.deepEqual((await owner.sync.pull(feed.nextSeq)).changes.map(event => [event.entityId, event.version]), [[created.party.id, 2]]);
    await assert.rejects(withTenant(a, tx => tx.update(partyOpeningEntries)
      .set({ amountPaise: 100 }).where(eq(partyOpeningEntries.id, openingEntry.id))), /append-only/);
    assert.deepEqual(await withTenant(b, tx => tx.select().from(partyOpeningEntries)), []);
    assert.deepEqual(await withTenant(b, tx => tx.select().from(partyDefinitions)), []);
    assert.deepEqual(await withTenant(b, tx => tx.select().from(parties)), []);
    const [rls] = (await pool.query("select count(*)::int as count from pg_class where relname in ('parties','party_definitions','party_opening_entries') and relrowsecurity and relforcerowsecurity")).rows;
    assert.equal(rls.count, 3);
  });

  await t.test("archive preserves parties referenced by ledger entries", async () => {
    const party = (await owner.parties.create(input("Party with transaction history"))).party;
    const entryId = uuidv7();
    await withTenant(a, tx => tx.insert(ledgerEntries).values({ id: entryId, businessId: a, partyId: party.id, amountPaise: 100, kind: "test" }));
    await assert.rejects(owner.parties.archive(party.id, mutation(1)), status(409));
    assert.equal((await owner.parties.get(party.id)).party.archivedAt, null);
    const [entry] = await withTenant(a, tx => tx.select().from(ledgerEntries).where(and(eq(ledgerEntries.businessId, a), eq(ledgerEntries.id, entryId))));
    assert.equal(entry?.amountPaise, 100);
  });
  await t.test("global summary and signed balance queries are independent of page, profile type and table filters", async () => {
    const businessId=uuidv7();
    await account.api.account.createBusiness({id:businessId,name:"Party summary fixture",stateCode:29});
    await pool.query("insert into memberships(id,user_id,business_id,role) values($1,$2,$3,'staff')",[uuidv7(),staff.id,businessId]);
    const access=await signAccessToken({sub:account.id,biz:businessId,role:"owner",did:null});
    const api=client(access), reader=client(await signAccessToken({sub:staff.id,biz:businessId,role:"staff",did:null}));
    const category=(await api.parties.categories.create(definitionInput("Summary category"))).definition;
    const created: PartyProfile[]=[];
    for (const [name,type,amountPaise,asOfDate] of [
      ["A customer payable","customer",-400000,"2026-01-01"],
      ["B supplier receivable","supplier",100000,"2026-01-01"],
      ["C supplier payable","supplier",-100000,"2026-01-01"],
      ["D settled","customer",0,"2026-01-01"],
      ["E future","customer",999999,"2027-01-01"],
      ["F archived legacy","supplier",70000,"2026-01-01"],
    ] as const) {
      created.push((await api.parties.create(input(name,{type,categoryId:category.id,...(amountPaise ? {openingEntry:{id:uuidv7(),amountPaise,asOfDate}} : {})}))).party);
    }
    // Simulate an imported archived profile with financial history. Normal archive correctly blocks this.
    await withTenant(businessId, tx=>tx.update(parties).set({deletedAt:new Date()}).where(eq(parties.id,created[5]!.id)));
    const date={asOfDate:"2026-11-30"};
    const expected={scope:"active-parties",...date,totalParties:5,toCollectPaise:100000,toPayPaise:500000,overdueReceivablePaise:0,overduePayablePaise:0};
    const feed=await api.sync.pull();
    assert.deepEqual(await api.parties.summary(date),expected);
    assert.deepEqual(await reader.parties.summary(date),expected);
    for(const page of [1,2,3]) {
      const result=await api.parties.list({...date,perPage:1,page,balanceDirection:"pay",sortBy:"balance",includeBalance:"true"});
      assert.equal(result.totalCount,2);
      assert.deepEqual(result.parties.map(p=>p.balancePaise), page===1?[-400000]:page===2?[-100000]:[]);
      assert.deepEqual(await api.parties.summary(date),expected);
    }
    assert.deepEqual((await api.parties.list({...date,includeBalance:"true",sortBy:"balance",sortOrder:"desc"})).parties.map(p=>p.balancePaise),[100000,0,0,-100000,-400000]);
    assert.equal((await api.parties.list({...date,balanceDirection:"pay",type:"customer"})).parties[0]?.id,created[0]!.id);
    assert.equal((await api.parties.list({...date,balanceDirection:"collect",search:"supplier",categoryId:category.id})).totalCount,1);
    assert.equal((await api.parties.list({...date,balanceDirection:"settled"})).totalCount,2);
    assert.equal((await api.parties.list({...date,includeArchived:"true",balanceDirection:"collect"})).totalCount,2);
    assert.equal((await api.parties.summary({asOfDate:"2025-12-31"})).toPayPaise,0);
    assert.equal((await api.parties.summary({asOfDate:"2027-01-01"})).toCollectPaise,1099999);
    assert.ok((await api.parties.list({...date})).parties.every(p=>!("balancePaise" in p)));
    assert.deepEqual(await api.sync.pull(),feed,"summary/list reads must not create sync writes");
    for(const q of ["page=1","search=A","includeArchived=true","asOfDate=2026-02-30","asOfDate=0000-01-01","businessId="+a]) {
      assert.equal((await fetch(baseUrl+"/parties/summary?"+q,{headers:{authorization:"Bearer "+access}})).status,400);
    }
    await assert.rejects(client().parties.summary(),status(401));
    await assert.rejects(account.api.parties.summary(),status(403));
    const empty=await outsider.parties.summary(date);
    assert.equal(empty.totalParties,0); assert.equal(empty.toCollectPaise,0); assert.equal(empty.toPayPaise,0);
    await pool.query("delete from memberships where user_id=$1 and business_id=$2",[staff.id,businessId]);
    await assert.rejects(reader.parties.summary(date),status(403));
  });

  await t.test("party aggregate overflow fails safely rather than rounding a money total", async () => {
    const businessId=uuidv7();
    await account.api.account.createBusiness({id:businessId,name:"Summary precision fixture",stateCode:29});
    const access=await signAccessToken({sub:account.id,biz:businessId,role:"owner",did:null});
    const api=client(access);
    for(const amountPaise of [Number.MAX_SAFE_INTEGER,1]) await api.parties.create(input("Precision fixture",{openingEntry:{id:uuidv7(),amountPaise,asOfDate:"2026-01-01"}}));
    const response=await fetch(baseUrl+"/parties/summary?asOfDate=2026-11-30",{headers:{authorization:"Bearer "+access}});
    assert.equal(response.status,500);
    assert.equal((await response.json() as {error:{code:string}}).error.code,"internal_error");
  });

});
