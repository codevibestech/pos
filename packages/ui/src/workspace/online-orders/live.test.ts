import { test } from "node:test";
import assert from "node:assert/strict";
import { createApiClient } from "@pos/api-client";
import {
  defaultOnlineStoreValues,
  onlineQuoteSchema,
  onlineStoreSettingsResponseSchema,
  storefrontCatalogResponseSchema,
  type LiveShopperSession,
} from "@pos/contracts";
import {
  createLiveMerchantOrders,
  createLiveStorefront,
  displayOnlineQuote,
  onlineInvoiceSelections,
} from "./live.ts";

const id = "01900000-0000-7000-8000-000000000001";
const itemId = "01900000-0000-7000-8000-000000000002";
const stamp = "2026-11-30T00:00:00Z";
const shipping = {
  name: "Test recipient",
  address: "Sample road",
  city: "Pune",
  stateCode: 27,
  pincode: "411001",
};
const quote = onlineQuoteSchema.parse({
  lines: [
    {
      itemId,
      name: "Test service",
      unit: "UNT",
      qtyMilli: 1000,
      ratePaise: 10000,
      gstRateBp: 1800,
      cessRateBp: 0,
      rateIsInclusive: false,
      totalPaise: 11800,
    },
  ],
  shipping,
  paymentMethod: "cod",
  supplyType: "intra",
  merchandisePaise: 11800,
  merchandiseTaxPaise: 1800,
  deliveryCharge: { id, name: "Delivery", amountPaise: 1000, gstRateBp: 1800, cessRateBp: 0 },
  deliveryPaise: 1180,
  totalPaise: 12980,
});
const catalog = storefrontCatalogResponseSchema.parse({
  store: {
    slug: "test-store",
    name: "Test store",
    phone: null,
    tagline: null,
    orderPolicy: null,
    minOrderPaise: 0,
    deliveryChargePaise: 1000,
    freeDeliveryFromPaise: null,
    limitOrdersToStock: true,
    deliveryGstRateBp: 1800,
    paymentMethods: ["cod", "upi"],
  },
  categories: [],
  nextOffset: 30,
  items: [
    {
      id: itemId,
      name: "Test service",
      description: null,
      category: null,
      unit: "UNT",
      salePricePaise: 10000,
      wholesale: { pricePaise: 8000, priceIncludesTax: true, minQtyMilli: 2000 },
      gstRateBp: 1800,
      cessRateBp: 0,
      priceIsInclusive: false,
      inStock: null,
    },
  ],
});

function fixture(phone = "+919000000002") {
  let settings = onlineStoreSettingsResponseSchema.parse({
    onlineStore: {
      businessId: id,
      slug: "test-store",
      published: true,
      version: 1,
      updatedAt: stamp,
      updatedByUserId: id,
      values: { ...defaultOnlineStoreValues, deliveryGstRateBp: 1800 },
    },
  });
  let savedProfile: typeof shipping | null = null;
  const calls: { path: string; method: string; body: unknown; authorization: string | null }[] = [];
  const api = createApiClient({
    baseUrl: "https://fixture.invalid",
    tokens: {
      getAccessToken: async () => "merchant-token",
      getRefreshToken: async () => null,
      saveTokens: async () => {},
      clearTokens: async () => {},
    },
    fetch: async (url, init) => {
      const path = new URL(String(url));
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({
        path: path.pathname + path.search,
        method: init?.method ?? "GET",
        body,
        authorization: new Headers(init?.headers).get("authorization"),
      });
      let result: unknown;
      if (path.pathname === "/businesses/current/online-store") {
        if (body) {
          const { slug, published, ...changes } = body.changes;
          settings = onlineStoreSettingsResponseSchema.parse({
            onlineStore: {
              ...settings.onlineStore,
              slug: slug ?? settings.onlineStore.slug,
              published: published ?? settings.onlineStore.published,
              version: settings.onlineStore.version + 1,
              values: { ...settings.onlineStore.values, ...changes },
            },
          });
        }
        result = settings;
      } else if (path.pathname === "/online-orders")
        result = {
          orders: [
            {
              id,
              quotationNumber: "ON-000123",
              date: "2026-11-30",
              expiresOn: "2026-12-30",
              status: "invoiced",
              paymentMethod: "upi",
              totalPaise: 12980,
              version: 2,
              createdAt: stamp,
              customerName: shipping.name,
              customerPhone: "+919000000001",
              invoiceId: itemId,
            },
          ],
          nextOffset: 50,
        };
      else if (path.pathname.endsWith("/catalog")) result = catalog;
      else if (path.pathname.endsWith("/auth/login") || path.pathname.endsWith("/auth/register"))
        result = {
          accessToken: "shopper-token-for-synthetic-test",
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        };
      else if (path.pathname === "/storefronts/test-store/profile") {
        if (init?.method === "PUT") savedProfile = body.profile;
        result = { phone: "+919000000001", profile: savedProfile };
      } else if (path.pathname.endsWith("/checkout/quote"))
        result = {
          quote,
          quoteToken: "review-token-for-synthetic-test",
          expiresAt: new Date(Date.now() + 600000).toISOString(),
        };
      else if (path.pathname === "/storefronts/test-store/orders")
        result = {
          orders: [{
            id, quotationNumber: "ON-000123", date: "2026-11-30", expiresOn: "2026-12-30",
            status: "cancelled", paymentMethod: "upi", totalPaise: 12980, itemCount: 2,
            version: 2, createdAt: stamp,
          }],
          page: 2, perPage: 1, total: 2,
        };
      else throw new Error("Unexpected request " + path.pathname);
      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });
  return {
    api,
    calls,
    merchant: createLiveMerchantOrders(
      (work) => work(api),
      (work) => work(api),
      id,
      phone,
    ),
  };
}

test("merchant settings map inverse phone visibility, patch only changes and preserve hidden delivery GST", async () => {
  const { merchant, calls } = fixture();
  const current = await merchant.settings();
  assert.equal(current.values.hidePhone, true);
  assert.equal(current.values.deliveryGstRateBp, 1800);
  const result = await merchant.saveSettings({
    mutationId: id,
    baseVersion: current.version,
    values: { ...current.values, hidePhone: false, tagline: "Updated" },
  });
  assert.equal(result.version, 2);
  assert.equal(result.values.deliveryGstRateBp, 1800);
  assert.deepEqual(calls[1]!.body, {
    mutationId: id,
    baseVersion: 1,
    changes: { showBusinessPhone: true, tagline: "Updated" },
  });
  await assert.rejects(
    merchant.saveSettings({
      mutationId: itemId,
      baseVersion: 2,
      values: { ...result.values, showMrp: true },
    }),
    /not available/,
  );
  await assert.rejects(
    merchant.saveSettings({
      mutationId: itemId,
      baseVersion: 2,
      values: { ...result.values, upiEnabled: true },
    }),
    /Select an active UPI/,
  );
  assert.equal(calls.length, 2);
});

test("merchant summaries retain real lifecycle and string numbers without per-row detail or invented totals", async () => {
  const { merchant, calls } = fixture();
  const page = await merchant.orders({ page: 2, perPage: 25, search: "recipient" });
  assert.equal(page.orders[0]!.number, "ON-000123");
  assert.equal(page.orders[0]!.status, "invoiced");
  assert.equal(page.orders[0]!.payment, "upi");
  assert.equal(page.orders[0]!.invoiceId, itemId);
  assert.equal(page.total, null);
  assert.equal(page.hasMore, true);
  assert.equal(calls.length, 1);
  assert.match(calls[0]!.path, /offset=25/);
  assert.match(calls[0]!.path, /q=recipient/);
  await assert.rejects(merchant.orders({ sort: "asc" }), /not available/);
  await assert.rejects(merchant.history(id), /not available/);
  await assert.rejects(merchant.deleteOrder({ id, mutationId: itemId }), /not available/);
  assert.equal(calls.length, 1);
});

test("merchant reads share identical pending requests and fetch again after settlement", async () => {
  const { merchant, calls } = fixture();
  const [first, repeated, nextPage] = await Promise.all([
    merchant.orders(),
    merchant.orders({ page: 1, perPage: 25, sort: "desc" }),
    merchant.orders({ page: 2 }),
    merchant.settings(),
    merchant.settings(),
  ]);
  assert.deepEqual(first, repeated);
  assert.equal(nextPage.orders.length, 1);
  assert.deepEqual(calls.map((call) => new URL(call.path, "https://test.invalid").pathname).sort(), [
    "/businesses/current/online-store", "/online-orders", "/online-orders",
  ]);
  await merchant.orders();
  await merchant.settings();
  assert.equal(calls.length, 5);
});

test("public catalogue preserves tier thresholds, pages and boolean stock; public auth never sends merchant tokens", async () => {
  const { api, calls } = fixture();
  let session: LiveShopperSession | null = null;
  const client = createLiveStorefront(api, "test-store", {
    read: () => session,
    save: (value) => {
      session = value;
    },
  });
  const result = await client.catalogue({ q: "Test", offset: 30 });
  assert.equal(result.nextOffset, 30);
  assert.equal(result.items[0]!.availableQtyMilli, null);
  assert.equal(result.items[0]!.inStock, null);
  assert.equal(result.items[0]!.wholesaleMinQtyMilli, 2000);
  const estimate = await client.quote({ lines: [{ itemId, qtyMilli: 2000 }] });
  assert.equal(estimate.itemsTotalPaise, 16000);
  const signedIn = await client.signIn!({ phone: "9000000001", password: "Test password" }, true);
  assert.equal(signedIn.phone, "+919000000001");
  assert.equal((await client.profile(signedIn.accessToken)).profile, null);
  assert.deepEqual((await client.saveProfile(signedIn.accessToken, id, shipping)).profile, shipping);
  const restored = createLiveStorefront(api, "test-store", {
    read: () => session,
    save: (value) => {
      session = value;
    },
  });
  assert.deepEqual(await restored.profile(signedIn.accessToken), {
    phone: signedIn.phone,
    profile: shipping,
  });
  assert.deepEqual(calls[3], {
    path: "/storefronts/test-store/profile",
    method: "PUT",
    body: { mutationId: id, profile: shipping },
    authorization: "Bearer shopper-token-for-synthetic-test",
  });
  const final = await client.quote(
    { lines: [{ itemId, qtyMilli: 1000 }] },
    { token: signedIn.accessToken, profile: shipping, paymentMethod: "cod" },
  );
  assert.equal(final.totalPaise, 12980);
  assert.equal(final.deliveryPaise, 1180);
  assert.equal(final.review?.token, "review-token-for-synthetic-test");
  assert.equal(calls[0]!.authorization, null);
  assert.equal(calls[1]!.authorization, null);
  assert.equal(calls[2]!.authorization, "Bearer shopper-token-for-synthetic-test");
  await assert.rejects(client.profile("a-different-shopper-session"), /original store account/);
  const history = await client.orders(signedIn.accessToken, { page: 2, perPage: 1 });
  assert.deepEqual(history, {
    orders: [{ id, number: "ON-000123", createdAt: stamp, status: "cancelled", payment: "upi", itemCount: 2, totalPaise: 12980 }],
    page: 2, perPage: 1, total: 2,
  });
  assert.deepEqual(calls.at(-1), {
    path: "/storefronts/test-store/orders?page=2&perPage=1", method: "GET", body: null,
    authorization: "Bearer shopper-token-for-synthetic-test",
  });
  const requestsBeforeSignOut = calls.length;
  await client.logout(signedIn.accessToken);
  assert.equal(session, null);
  await assert.rejects(client.profile(signedIn.accessToken), /Sign in again/);
  await assert.rejects(client.orders(signedIn.accessToken), /Sign in again/);
  assert.equal(calls.length, requestsBeforeSignOut);
});

test("snapshot display includes delivery tax once and conversion never guesses inventory or allocations", () => {
  const view = displayOnlineQuote(quote);
  assert.equal(view.taxablePaise, 10000);
  assert.equal(view.taxPaise, 1800);
  assert.equal(view.deliveryPaise, 1180);
  assert.equal(view.totalPaise, 12980);
  assert.throws(() => onlineInvoiceSelections(quote, []), /original order item is unavailable/);
});

test("URL-only save accepts a normalized business phone without sending unsupported preferences", async () => {
  const { merchant, calls } = fixture("9000000002");
  const current = await merchant.settings();
  assert.equal(current.values.phone, "+919000000002");
  await merchant.saveSettings({
    mutationId: id,
    baseVersion: current.version,
    values: { ...current.values, slug: "updated-store", phone: "+919000000002" },
  });
  assert.deepEqual(calls[1]!.body, {
    mutationId: id,
    baseVersion: 1,
    changes: { slug: "updated-store" },
  });
});
