import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";
import { createApiClient, ApiError } from "@pos/api-client";
import { apiPath, apiRoutes, localCommandSchema, type LocalCommand, type QuotationDocumentDraft } from "@pos/contracts";
import { createLegacyTestAccount } from "../auth/test-accounts.ts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;

test("manual quotations: device numbering, versions, cancel, one-shot conversion, sync and tenancy", { skip: !databaseUrl }, async (t) => {
  process.env.DATABASE_URL = databaseUrl!;
  process.env.NODE_ENV = "test";
  process.env.AUTH_METHOD = "password";
  process.env.JWT_SECRET ??= "quotation-tests-at-least-32-characters";
  const { createApp } = await import("../../app.ts");
  const { closeDb } = await import("../../db/client.ts");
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
  const account = await createLegacyTestAccount(baseUrl, `+91${randomInt(6_000_000_000, 9_999_999_999)}`, "quotation synthetic password");
  const businessId = uuidv7(), otherBusiness = uuidv7(), webDevice = uuidv7(), desktopDevice = uuidv7(), itemId = uuidv7();
  const root = client(account.accessToken);
  await root.account.createBusiness({ id: businessId, name: "Quotation synthetic business", stateCode: 29 });
  await root.account.createBusiness({ id: otherBusiness, name: "Other quotation business", stateCode: 29 });
  await withTenant(businessId, async (tx) => {
    await tx.insert(devices).values([{ id: webDevice, businessId, counterCode: "W1" }, { id: desktopDevice, businessId, counterCode: "D1", platform: "windows" }]);
    await tx.insert(items).values({ id: itemId, businessId, name: "Synthetic notebook", hsn: "4820", unit: "PCS" });
  });
  const token = (did: string, biz = businessId) => signAccessToken({ sub: account.userId, biz, did, role: "owner" });
  const web = client(await token(webDevice)), desktop = client(await token(desktopDevice));
  const outsider = client(await token(webDevice, otherBusiness));
  const status = (expected: number) => (error: unknown) => error instanceof ApiError && error.status === expected;
  const party = (await web.parties.create({ id: uuidv7(), mutationId: uuidv7(), name: "Synthetic customer", type: "customer", stateCode: 29 })).party;
  const draft = (date = "2026-12-09", qtyMilli = 2000): QuotationDocumentDraft => ({
    date, expiresOn: "", party: { id: party.id, name: party.name, phone: "", address: "", shippingAddress: "", creditDays: 0 },
    shippingAddress: "", supplyType: "intra",
    lines: [{ itemId, name: "Synthetic notebook", unit: "PCS", description: "", hsn: "4820", batch: "", manufacturedOn: "", expiresOn: "",
      qtyMilli, ratePaise: 15000, gstRateBp: 1800, cessRateBp: 0, rateIsInclusive: false, discount: { type: "amount", amountPaise: 0 } }],
    charges: [], discount: null, roundOff: false, manualRoundOffPaise: 0, notes: "", terms: "", preparedBy: "",
  });
  const create = (api = web, value = draft()) => api.quotations.create({ id: uuidv7(), mutationId: uuidv7(), draft: value });

  const first = await create();
  await t.test("Web numbers come from the browser device's own series and replay exactly", async () => {
    assert.equal(first.number, "QTN/W1/2627/0001");
    assert.deepEqual([first.status, first.version, first.versions.length, first.versions[0]!.action], ["open", 1, 1, "created"]);
    assert.equal((await create()).number, "QTN/W1/2627/0002");
    assert.equal((await create(web, draft("2027-04-02"))).number, "QTN/W1/2728/0001");
    const request = { id: uuidv7(), mutationId: uuidv7(), draft: draft() };
    const once = await web.quotations.create(request);
    assert.deepEqual(await web.quotations.create(request), once);
  });

  await t.test("edits need the current version and keep the number's financial year", async () => {
    const edited = await web.quotations.update(first.id, { mutationId: uuidv7(), baseVersion: 1, draft: draft("2026-12-10", 3000) });
    assert.deepEqual([edited.version, edited.date, edited.versions.map((row) => row.action)], [2, "2026-12-10", ["created", "updated"]]);
    assert.equal(edited.versions[0]!.draft.lines[0]!.qtyMilli, 2000);
    await assert.rejects(web.quotations.update(first.id, { mutationId: uuidv7(), baseVersion: 1, draft: draft() }), status(409));
    await assert.rejects(web.quotations.update(first.id, { mutationId: uuidv7(), baseVersion: 2, draft: draft("2027-04-02") }), status(400));
  });

  await t.test("members read, only owners write, and reads stay inside the business", async () => {
    const { pool } = await import("../../db/client.ts");
    const member = await createLegacyTestAccount(baseUrl, `+91${randomInt(6_000_000_000, 9_999_999_999)}`, "quotation member password");
    await pool.query("INSERT INTO memberships(id,user_id,business_id,role) VALUES($1,$2,$3,'staff')", [uuidv7(), member.userId, businessId]);
    const staff = client(await signAccessToken({ sub: member.userId, biz: businessId, did: webDevice, role: "staff" }));
    assert.equal((await staff.quotations.get(first.id)).number, first.number);
    await assert.rejects(staff.quotations.create({ id: uuidv7(), mutationId: uuidv7(), draft: draft() }), status(403));
    await assert.rejects(outsider.quotations.get(first.id), status(404));
    assert.equal((await outsider.quotations.list()).quotations.length, 0);
  });

  await t.test("conversion links exactly one live Sales Invoice for the same party", async () => {
    const quote = await create();
    const invoice = await web.transactions.create({
      id: uuidv7(), mutationId: uuidv7(), partyId: party.id, number: "INV/W1/2627/0001", kind: "sale", date: "2026-12-09",
      supplyType: "intra", dueDate: "2026-12-09", lines: [{ id: uuidv7(), itemId, qtyMilli: 2000, ratePaise: 15000, gstRateBp: 1800 }],
    });
    const invoiceId = invoice.transaction.id;
    const converted = await web.quotations.convert(quote.id, { mutationId: uuidv7(), baseVersion: 1, invoiceId });
    assert.deepEqual([converted.status, converted.invoiceId, converted.version], ["converted", invoiceId, 2]);
    await assert.rejects(web.quotations.convert(quote.id, { mutationId: uuidv7(), baseVersion: 2, invoiceId }), status(409));
    await assert.rejects(web.quotations.update(quote.id, { mutationId: uuidv7(), baseVersion: 2, draft: draft() }), status(409));
    const other = await create();
    await assert.rejects(web.quotations.convert(other.id, { mutationId: uuidv7(), baseVersion: 1, invoiceId }), status(409));
  });

  await t.test("cancelled quotations are kept and cannot convert", async () => {
    const quote = await create();
    const cancelled = await web.quotations.cancel(quote.id, { mutationId: uuidv7(), baseVersion: 1 });
    assert.deepEqual([cancelled.status, cancelled.number, cancelled.versions.at(-1)!.action], ["cancelled", quote.number, "cancelled"]);
    await assert.rejects(web.quotations.cancel(quote.id, { mutationId: uuidv7(), baseVersion: 2 }), status(409));
    assert.ok((await web.quotations.list({ status: "cancelled" })).quotations.some((row) => row.id === quote.id));
  });

  await t.test("offline uploads keep the device-issued number and are revalidated", async () => {
    const command = (operation: LocalCommand["operation"], resourceId: string, payload: object, dependsOn: string[] = []) => {
      const mutationId = uuidv7();
      return localCommandSchema.parse({ mutationId, operation, resourceId, payload: { ...payload, mutationId }, dependsOn });
    };
    const id = uuidv7();
    const created = command("quotation.create", id, { id, number: "QTN/D1/2627/0007", draft: draft() });
    const edited = command("quotation.update", id, { baseVersion: 1, draft: draft("2026-12-11") }, [created.mutationId]);
    const otherId = uuidv7();
    const wrongSeries = command("quotation.create", otherId, { id: otherId, number: "QTN/W1/2627/0099", draft: draft() });
    const { results } = await desktop.sync.push({ commands: [created, edited, wrongSeries] });
    assert.deepEqual(results.map((row) => row.status), ["accepted", "accepted", "rejected"]);
    assert.equal((await desktop.quotations.get(id)).number, "QTN/D1/2627/0007");
    const stale = await desktop.sync.push({ commands: [command("quotation.cancel", id, { baseVersion: 1 })] });
    assert.equal(stale.results[0]?.status, "conflict");
  });

  await t.test("quotation-v1 downloads carry every quotation with its history", async () => {
    const legacy = await web.sync.startDownload({ requestId: uuidv7(), cursor: null, formatVersion: 1 });
    assert.ok(!legacy.datasets.includes("quotation"));
    const bootstrap = await web.sync.startDownload({ requestId: uuidv7(), cursor: null, formatVersion: 1, includeQuotations: true });
    assert.ok(bootstrap.includeQuotations && bootstrap.datasets.includes("quotation"));
    const rows = (await web.sync.downloadPage(bootstrap.id, 0)).entries;
    const saved = rows.find((row) => row.kind === "record" && row.record.entity === "quotation" && row.record.recordId === first.id);
    assert.ok(saved?.kind === "record" && saved.record.version === 2);
    await web.quotations.cancel(first.id, { mutationId: uuidv7(), baseVersion: 2 });
    const next = await web.sync.startDownload({ requestId: uuidv7(), cursor: bootstrap.id, formatVersion: 1, includeQuotations: true });
    assert.deepEqual(next.datasets, ["quotation"]);
  });

  await t.test("the REST create route rejects a number from another device's series", async () => {
    const response = await fetch(baseUrl + apiPath(apiRoutes.quotations, "collection"), {
      method: "POST",
      headers: { authorization: "Bearer " + (await token(webDevice)), "content-type": "application/json" },
      body: JSON.stringify({ id: uuidv7(), mutationId: uuidv7(), number: "QTN/D1/2627/0100", draft: draft() }),
    });
    assert.equal(response.status, 400);
  });
});
