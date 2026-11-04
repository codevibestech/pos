import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";
import {
  defaultInvoiceSettingsValues, invoiceSettingsResponseSchema,
  invoiceSettingsCatalogsSchema, MAX_PROFILE_VERSION, resolveInvoiceTerms,
} from "@pos/contracts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
const settingsPath = "/businesses/current/invoice-settings";
const catalogsPath = "/businesses/invoice-settings/catalogs";

test("invoice settings over HTTP with PostgreSQL, mutation replay and FORCE RLS", { skip: !databaseUrl }, async (t) => {
  process.env.DATABASE_URL = databaseUrl!;
  process.env.JWT_SECRET ??= "integration-test-secret-at-least-32-characters";
  process.env.NODE_ENV = "test";
  process.env.AUTH_METHOD = "password";
  const { createApp } = await import("../../app.ts");
  const { pool, closeDb } = await import("../../db/client.ts");
  const { withTenant } = await import("../../db/tenant.ts");
  const { businesses } = await import("../../db/schema/businesses.ts");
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
      phone: `+91${randomInt(6_000_000_000, 9_999_999_999)}`, password: "invoice settings integration password",
    }, "POST");
    assert.equal(response.status, 201);
    const claims = await verifyAccessToken(response.data.accessToken);
    assert.ok(claims);
    return { accessToken: response.data.accessToken as string, userId: claims.sub };
  }
  const account = await register();
  const secondOwner = await register();
  const a = uuidv7(); const b = uuidv7(); const deviceId = uuidv7();
  async function createBusiness(id = uuidv7()) {
    const response = await call("/account/businesses", account.accessToken, { id, name: "Invoice settings test business", stateCode: 29 }, "POST");
    assert.equal(response.status, 201);
    return id;
  }
  await createBusiness(a); await createBusiness(b);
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
  async function current(auth = ownerA) {
    const response = await call(settingsPath, auth);
    assert.equal(response.status, 200);
    return invoiceSettingsResponseSchema.parse(response.data).invoiceSettings;
  }
  async function feed(auth = ownerA) {
    const response = await call("/sync/pull?since=0", auth);
    assert.equal(response.status, 200);
    return response.data.changes as any[];
  }
  const patch = (changes: unknown, baseVersion: number, mutationId = uuidv7()) => ({ mutationId, baseVersion, changes });
  let firstRequest: ReturnType<typeof patch>;
  let firstResult: unknown;

  await t.test("non-bypass application role and forced RLS fail closed without a tenant", async () => {
    const role = (await pool.query("select rolsuper,rolbypassrls from pg_roles where rolname=current_user")).rows[0];
    assert.equal(role.rolsuper, false); assert.equal(role.rolbypassrls, false);
    const table = (await pool.query("select relrowsecurity,relforcerowsecurity from pg_class where oid='business_invoice_settings'::regclass")).rows[0];
    assert.equal(table.relrowsecurity, true); assert.equal(table.relforcerowsecurity, true);
    await pool.query("select count(*)::int n from business_invoice_settings").then(
      result => assert.equal(result.rows[0].n, 0),
      (error: { code: string }) => assert.equal(error.code, "22P02"),
    );
  });
  await t.test("catalogs allow account sessions; settings require business selection and owner writes", async () => {
    assert.equal((await call(catalogsPath)).status, 401);
    const catalogResult = await call(catalogsPath, account.accessToken);
    assert.equal(catalogResult.status, 200);
    const catalogs = invoiceSettingsCatalogsSchema.parse(catalogResult.data);
    assert.equal(catalogs.documentTypes.length, 10); assert.equal(catalogs.themes.length, 9);
    assert.equal(catalogs.capabilities.settingsPersistence, true);
    assert.equal(catalogs.capabilities.bankSelection, true); assert.equal(catalogs.capabilities.mediaUploads, false);
    assert.equal(catalogResult.headers.get("cache-control"), "no-store");
    assert.equal((await call(settingsPath)).status, 401);
    assert.equal((await call(settingsPath, account.accessToken)).status, 403);
    assert.equal((await call(settingsPath, account.accessToken, patch({ general: { showTimestamp: true } }, 0))).status, 403);
    for (const role of ["owner", "manager", "staff"] as const) {
      const auth = await token(a, role);
      assert.equal((await call(settingsPath, auth)).status, 200);
      if (role !== "owner") assert.equal((await call(settingsPath, auth, patch({ general: { showTimestamp: true } }, 0))).status, 403);
    }
    assert.equal((await feed()).length, 1);
  });
  await t.test("first GET returns explicit complete defaults without storing or emitting a change", async () => {
    const initial = await current();
    assert.equal(initial.businessId, a); assert.equal(initial.schemaVersion, 1); assert.equal(initial.version, 0);
    assert.equal(initial.updatedAt, null); assert.equal(initial.updatedByUserId, null);
    assert.equal(initial.bankAccountId, null); assert.equal(initial.paymentQrBankAccountId, null); assert.equal(initial.signatureAsset, null);
    assert.deepEqual(initial.values, defaultInvoiceSettingsValues());
    assert.deepEqual(await current(), initial);
    assert.deepEqual(await withTenant(a, tx => tx.select().from(businessInvoiceSettings)), []);
    assert.equal((await feed()).length, 1);
    assert.equal((await call(settingsPath, ownerA)).headers.get("cache-control"), "no-store");
  });
  await t.test("all supported groups persist, normalize and publish one exact full create payload", async () => {
    const values = defaultInvoiceSettingsValues();
    for (const key of Object.keys(values.general) as (keyof typeof values.general)[]) values.general[key] = !values.general[key];
    values.invoiceDetails = { showPoNumber: true, showEwayBillNumber: true, showVehicleNumber: true, customFields: [
      { id: uuidv7(), label: "  Invoice field  ", defaultValue: "Default invoice value", visible: false },
    ] };
    values.partyDetails.customFields = [{ id: uuidv7(), label: "Party field", defaultValue: "Default party value", visible: true }];
    values.itemTable.columns.reverse();
    values.itemTable.columns[0]!.label = "  Manufactured  "; values.itemTable.columns[0]!.visible = true;
    values.itemTable.customColumns = [{ id: uuidv7(), label: "Item extra", defaultValue: "Item default", visible: false }];
    values.appearance = { theme: "modern", sharingTheme: "simple", colorDark: "#aabbcc", colorLight: "#ddeeff" };
    values.terms.defaultText = "Default terms\nSecond line";
    values.terms.documents["sales-invoice"] = "Sales terms";
    values.terms.documents["purchase-order"] = "";
    values.signature = { mode: "placeholder", showReceiverSignature: true };
    firstRequest = patch(values, 0);
    const response = await call(settingsPath, ownerA, firstRequest);
    assert.equal(response.status, 200); firstResult = response.data;
    const saved = await current();
    assert.deepEqual(response.data.invoiceSettings, saved);
    assert.equal(saved.version, 1); assert.equal(saved.updatedByUserId, account.userId); assert.ok(saved.updatedAt);
    assert.equal(saved.values.invoiceDetails.customFields[0]!.label, "Invoice field");
    assert.equal(saved.values.invoiceDetails.customFields[0]!.visible, false);
    assert.equal(saved.values.partyDetails.customFields[0]!.visible, true);
    assert.equal(saved.values.itemTable.columns[0]!.label, "Manufactured");
    assert.equal(saved.values.appearance.colorDark, "#AABBCC");
    assert.equal(saved.values.appearance.colorLight, "#DDEEFF");
    assert.deepEqual(saved.values.general, values.general);
    assert.equal(saved.values.signature.mode, "placeholder"); assert.equal(saved.signatureAsset, null);
    assert.equal(values.appearance.colorDark, "#aabbcc"); // HTTP transport did not mutate the caller's object.
    const entries = await feed();
    assert.equal(entries.length, 2);
    const entry = entries[1];
    assert.equal(entry.entity, "invoice-settings"); assert.equal(entry.entityId, a); assert.equal(entry.op, "create");
    assert.equal(entry.version, 1); assert.equal(entry.deviceId, deviceId); assert.deepEqual(entry.payload, saved);
    const profile = await call("/businesses/current", ownerA);
    assert.equal(profile.data.business.version, 1); // Independent settings version.
  });
  await t.test("partial groups and per-document terms merge; arrays replace in supplied order", async () => {
    const before = await current();
    const response = await call(settingsPath, ownerA, patch({
      general: { showTimestamp: false }, invoiceDetails: { customFields: [] },
      terms: { documents: { "credit-note": "Credit note terms" } },
    }, before.version));
    assert.equal(response.status, 200);
    const after = await current();
    assert.equal(after.version, before.version + 1);
    assert.deepEqual(after.values.general, { ...before.values.general, showTimestamp: false });
    assert.deepEqual(after.values.invoiceDetails, { ...before.values.invoiceDetails, customFields: [] });
    assert.deepEqual(after.values.partyDetails, before.values.partyDetails);
    assert.deepEqual(after.values.itemTable, before.values.itemTable);
    assert.equal(after.values.terms.documents["sales-invoice"], "Sales terms");
    assert.equal(after.values.terms.documents["credit-note"], "Credit note terms");
    assert.equal(after.values.terms.documents["purchase-order"], "");
    assert.equal(resolveInvoiceTerms(after.values, "purchase-order"), "");
    assert.equal(resolveInvoiceTerms(after.values, "debit-note"), "Default terms\nSecond line");
    const reset = await call(settingsPath, ownerA, patch({ terms: { documents: { "sales-invoice": null } } }, after.version));
    assert.equal(reset.status, 200);
    assert.equal(resolveInvoiceTerms(reset.data.invoiceSettings.values, "sales-invoice"), "Default terms\nSecond line");
    const entries = await feed(); assert.equal(entries.at(-1).op, "update");
    assert.deepEqual(entries.at(-1).payload, reset.data.invoiceSettings);
  });
  await t.test("identical retries return the original response after later edits, without another event", async () => {
    const before = await current(); const countBefore = (await feed()).length;
    const reordered = { ...firstRequest, changes: Object.fromEntries(Object.entries(firstRequest.changes as object).reverse()) };
    assert.deepEqual((await call(settingsPath, ownerA, reordered)).data, firstResult);
    assert.deepEqual(await current(), before); assert.equal((await feed()).length, countBefore);
    assert.equal((await call(settingsPath, ownerA, { ...firstRequest, changes: { general: { showTimestamp: false } } })).status, 409);
    assert.equal((await call(settingsPath, await token(a, "owner", secondOwner.userId), firstRequest)).status, 409);
    assert.equal((await call("/businesses/current", ownerA, patch({ city: "Cross-operation collision" }, 1, firstRequest.mutationId))).status, 409);
    assert.deepEqual(await current(), before); assert.equal((await feed()).length, countBefore);
  });
  await t.test("another tenant cannot replay a globally used mutation ID or observe its result", async () => {
    const response = await call(settingsPath, ownerB, patch({ general: { showTimestamp: true } }, 0, firstRequest.mutationId));
    assert.equal(response.status, 409);
    assert.ok(!JSON.stringify(response.data).includes("Sales terms"));
    assert.equal((await current(ownerB)).version, 0);
    assert.deepEqual(await withTenant(b, tx => tx.select().from(businessInvoiceSettings)), []);
    assert.equal((await feed(ownerB)).length, 1);
  });
  await t.test("tenant overrides cannot select or update foreign settings", async () => {
    const before = await current();
    assert.equal((await call(`${settingsPath}?businessId=${b}`, ownerA)).status, 400);
    assert.equal((await call(settingsPath, ownerA, undefined, "GET", { "x-business-id": b })).data.invoiceSettings.businessId, a);
    assert.equal((await call(settingsPath, ownerA, { ...patch({ general: { showTimestamp: true } }, before.version), businessId: b })).status, 400);
    assert.equal((await call(settingsPath, ownerA, patch({ businessId: b }, before.version))).status, 400);
    assert.equal((await call(`${settingsPath}?businessId=${b}`, ownerA, patch({ general: { showTimestamp: true } }, before.version))).status, 400);
    assert.deepEqual((await withTenant(a, tx => tx.select().from(businessInvoiceSettings))).map(row => row.businessId), [a]);
    assert.deepEqual(await withTenant(b, tx => tx.select().from(businessInvoiceSettings).where(eq(businessInvoiceSettings.businessId, a))), []);
    assert.deepEqual(await withTenant(b, tx => tx.update(businessInvoiceSettings).set({ version: 900 }).where(eq(businessInvoiceSettings.businessId, a)).returning()), []);
    await pool.query("select count(*)::int n from business_invoice_settings").then(
      result => assert.equal(result.rows[0].n, 0),
      (error: { code: string }) => assert.equal(error.code, "22P02"),
    );
    assert.deepEqual(await current(), before);
  });
  await t.test("concurrent first saves reject stale versions; concurrent same-ID retries write exactly once", async () => {
    const id = await createBusiness(); const auth = await token(id);
    const requests = [patch({ general: { showTimestamp: true } }, 0), patch({ general: { showPhoneNumber: false } }, 0)];
    const results = await Promise.all(requests.map(body => call(settingsPath, auth, body)));
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    assert.equal((await current(auth)).version, 1); assert.equal((await feed(auth)).length, 2);
    const retry = patch({ signature: { mode: "empty-space" } }, 1);
    const responses = await Promise.all([call(settingsPath, auth, retry), call(settingsPath, auth, retry)]);
    assert.ok(responses.every(response => response.status === 200));
    assert.deepEqual(responses[0]!.data, responses[1]!.data);
    assert.equal((await current(auth)).version, 2); assert.equal((await feed(auth)).length, 3);
  });
  await t.test("invalid and unsupported settings leave settings, mutations and feed untouched", async () => {
    const before = await current(); const countBefore = (await feed()).length;
    const duplicateId = uuidv7();
    const invalidChanges = [
      {}, { general: {} }, { terms: {} }, { terms: { documents: {} } },
      { general: { showTimestamp: "true" } }, { general: { tcsEnabled: true } },
      { sourceTax: { tcsEnable: true } }, { bankAccountId: uuidv7() }, { signatureAsset: "https://example.test/asset" },
      { signature: { assetUrl: "https://example.test/asset" } }, { signature: { mode: "uploaded" } },
      { appearance: { theme: "unknown" } }, { appearance: { colorDark: "red" } },
      { terms: { defaultText: "x".repeat(501) } }, { terms: { documents: { invalid: "terms" } } },
      { itemTable: { columns: [] } },
      { itemTable: { columns: defaultInvoiceSettingsValues().itemTable.columns.map(() => ({ key: "rate", label: "Rate", visible: true })) } },
      { invoiceDetails: { customFields: [{ id: duplicateId, label: "A", defaultValue: "" }, { id: duplicateId, label: "B", defaultValue: "" }] } },
      { partyDetails: { customFields: [{ id: uuidv7(), label: " ", defaultValue: "" }] } },
    ];
    for (const changes of invalidChanges) {
      const body = patch(changes, before.version);
      const response = await call(settingsPath, ownerA, body);
      assert.equal(response.status, 400, JSON.stringify(changes));
      assert.deepEqual(await withTenant(a, tx => tx.select().from(appliedMutations).where(eq(appliedMutations.mutationId, body.mutationId))), []);
    }
    assert.equal((await call(settingsPath, ownerA, patch({ general: { showTimestamp: true } }, 0))).status, 409);
    assert.deepEqual(await current(), before); assert.equal((await feed()).length, countBefore);
  });
  await t.test("failed sync append rolls back first settings row and mutation reservation, then retries safely", async () => {
    const id = await createBusiness(); const auth = await token(id);
    const before = await current(auth); const countBefore = (await feed(auth)).length;
    const body = patch({ general: { showTimestamp: true } }, 0);
    const [counter] = await withTenant(id, tx => tx.delete(syncCounters).where(eq(syncCounters.businessId, id)).returning());
    assert.ok(counter);
    try {
      const response = await call(settingsPath, auth, body);
      assert.equal(response.status, 500); assert.equal(response.data.error.code, "internal_error");
      assert.deepEqual(await current(auth), before); assert.equal((await feed(auth)).length, countBefore);
      assert.deepEqual(await withTenant(id, tx => tx.select().from(businessInvoiceSettings)), []);
      assert.deepEqual(await withTenant(id, tx => tx.select().from(appliedMutations).where(eq(appliedMutations.mutationId, body.mutationId))), []);
    } finally {
      await withTenant(id, tx => tx.insert(syncCounters).values(counter));
    }
    assert.equal((await call(settingsPath, auth, body)).status, 200);
    assert.equal((await current(auth)).version, 1); assert.equal((await feed(auth)).length, countBefore + 1);
  });
  await t.test("deleted businesses cannot read defaults or save settings", async () => {
    const id = await createBusiness(); const auth = await token(id);
    const body = patch({ signature: { mode: "empty-space" } }, 0);
    assert.equal((await call(settingsPath, auth, body)).status, 200);
    const countBefore = (await feed(auth)).length;
    await withTenant(id, tx => tx.update(businesses).set({ deletedAt: new Date() }).where(eq(businesses.id, id)));
    assert.equal((await call(settingsPath, auth)).status, 404);
    assert.equal((await call(settingsPath, auth, body)).status, 404); // A replay cannot resurrect a deleted business.
    assert.equal((await feed(auth)).length, countBefore);
  });
  await t.test("wide versions remain integers and the version ceiling cannot overflow", async () => {
    const id = await createBusiness(); const auth = await token(id);
    assert.equal((await call(settingsPath, auth, patch({ signature: { mode: "empty-space" } }, 0))).status, 200);
    await withTenant(id, tx => tx.update(businessInvoiceSettings).set({ version: 40_000 }).where(eq(businessInvoiceSettings.businessId, id)));
    const wide = await call(settingsPath, auth, patch({ signature: { showReceiverSignature: true } }, 40_000));
    assert.equal(wide.status, 200); assert.equal(wide.data.invoiceSettings.version, 40_001);
    const maximum = MAX_PROFILE_VERSION;
    await withTenant(id, tx => tx.update(businessInvoiceSettings).set({ version: maximum - 1 }).where(eq(businessInvoiceSettings.businessId, id)));
    const last = await call(settingsPath, auth, patch({ signature: { mode: "none" } }, maximum - 1));
    assert.equal(last.status, 200); assert.equal(last.data.invoiceSettings.version, maximum);
    const countBefore = (await feed(auth)).length;
    assert.equal((await call(settingsPath, auth, patch({ signature: { mode: "none" } }, maximum))).status, 400);
    assert.equal((await call(settingsPath, auth, patch({ signature: { mode: "none" } }, maximum - 1))).status, 409);
    assert.equal((await current(auth)).version, maximum); assert.equal((await feed(auth)).length, countBefore);
  });
  await t.test("OpenAPI exposes strict shared schemas for all three settings operations", async () => {
    const response = await call("/openapi.json"); assert.equal(response.status, 200);
    const paths = response.data.paths;
    assert.ok(paths[settingsPath].get.responses["200"].content["application/json"].schema);
    assert.ok(paths[catalogsPath].get.responses["200"].content["application/json"].schema);
    const body = paths[settingsPath].patch.requestBody.content["application/json"].schema;
    assert.equal(body.additionalProperties, false);
    assert.deepEqual(body.required.sort(), ["baseVersion", "changes", "mutationId"]);
    assert.equal(body.properties.changes.additionalProperties, false);
  });
  await t.test("the portable API client validates and consumes real settings requests and responses", async () => {
    const { createApiClient } = await import("@pos/api-client");
    const client = createApiClient({ baseUrl: base, tokens: {
      getAccessToken: async () => ownerB, getRefreshToken: async () => null,
      saveTokens: async () => {}, clearTokens: async () => {},
    } });
    const catalogs = await client.invoiceSettings.catalogs();
    assert.equal(catalogs.version, 1); assert.equal(catalogs.documentTypes.length, 10);
    const before = (await client.invoiceSettings.current()).invoiceSettings;
    const response = await client.invoiceSettings.patch({
      mutationId: uuidv7(), baseVersion: before.version,
      changes: { general: { showTimestamp: true }, terms: { documents: { quotation: "Portable client terms" } } },
    });
    assert.equal(response.invoiceSettings.version, 1);
    assert.equal(response.invoiceSettings.values.general.showTimestamp, true);
    assert.equal(response.invoiceSettings.values.terms.documents.quotation, "Portable client terms");
    assert.deepEqual((await client.invoiceSettings.current()).invoiceSettings, response.invoiceSettings);
    const entries = await client.sync.pull();
    assert.equal(entries.changes.length, 2); assert.equal(entries.changes[1]!.entity, "invoice-settings");
    assert.deepEqual(entries.changes[1]!.payload, response.invoiceSettings);
    // Mutating a fetched client object cannot mutate either stored state or the shared defaults.
    response.invoiceSettings.values.general.showTimestamp = false;
    assert.equal((await client.invoiceSettings.current()).invoiceSettings.values.general.showTimestamp, true);
    assert.equal(defaultInvoiceSettingsValues().general.showTimestamp, false);
  });
});
