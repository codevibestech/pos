import { test } from "node:test";
import assert from "node:assert/strict";
import { uuidv7 } from "uuidv7";
import { createOnlineOrdersPreview } from "./preview.ts";

function fixture() {
  const entries = new Map<string, string>();
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  };
  const preview = createOnlineOrdersPreview(storage);
  return { preview, storage, merchant: preview.merchant("demo", "UI preview store") };
}
test("new business store uses the selected name and requires explicit creation", async () => {
  const { preview, storage } = fixture();
  const merchant = preview.merchant("selected-business", "Karan General Store");
  const initial = await merchant.settings();
  assert.equal(initial.version, 0);
  assert.equal(initial.values.enabled, false);
  assert.equal(initial.values.slug, "karan_general_store");
  await assert.rejects(() => preview.storefront(initial.values.slug).catalogue());
  await merchant.saveSettings({ mutationId: uuidv7(), baseVersion: 0, values: { ...initial.values, enabled: true } });
  assert.equal((await preview.storefront(initial.values.slug).catalogue()).name, "Karan General Store");
  const other = await preview.merchant("another-business", "Karan General Store").settings();
  assert.equal(other.values.slug, "karan_general_store_2");
  const reopened = createOnlineOrdersPreview(storage).merchant("selected-business", "Renamed Business");
  assert.equal((await reopened.settings()).values.slug, initial.values.slug);
  assert.equal((await preview.storefront(initial.values.slug).catalogue()).name, "Renamed Business");
});
test("local preview settings persist, validate and affect catalogue without HTTP", async () => {
  const { preview, storage, merchant } = fixture();
  const initial = await merchant.settings();
  assert.equal(initial.values.enabled, true);
  const store = preview.storefront(initial.values.slug);
  assert.equal((await store.catalogue()).items.length, 4);
  await merchant.saveSettings({
    mutationId: uuidv7(),
    baseVersion: initial.version,
    values: { ...initial.values, tagline: "Saved locally", showMrp: true, showWholesale: true },
  });
  assert.equal((await store.catalogue()).tagline, "Saved locally");
  assert.notEqual((await store.catalogue()).items[0]?.mrpPaise, null);
  assert.equal(
    (await createOnlineOrdersPreview(storage).merchant("demo", "UI preview store").settings())
      .version,
    2,
  );
  await assert.rejects(() =>
    merchant.saveSettings({
      mutationId: uuidv7(),
      baseVersion: initial.version,
      values: initial.values,
    }),
  );
});
test("demo checkout, retry, profile and history share one local order", async () => {
  const { preview, merchant } = fixture();
  const settings = await merchant.settings();
  const store = preview.storefront(settings.values.slug);
  const items = (await store.catalogue()).items;
  const printer = items.find((item) => item.name === "bt -58")!,
    bread = items.find((item) => item.name === "bread")!;
  const cart = {
    lines: [
      { itemId: printer.id, qtyMilli: 2000 },
      { itemId: bread.id, qtyMilli: 1000 },
    ],
  };
  const quote = await store.quote(cart);
  assert.equal(quote.totalPaise, 401500);
  assert.equal(quote.taxPaise, 5911);
  const challenge = await store.requestOtp("+919000000001");
  await assert.rejects(() => store.verifyOtp(challenge.challengeId, "000000"));
  const { token } = await store.verifyOtp(challenge.challengeId, "123456");
  await assert.rejects(() => store.verifyOtp(challenge.challengeId, "123456"));
  await store.saveProfile(token, uuidv7(), { name: "Demo buyer", address: "Sample address", stateCode: 10 });
  const request = {
    id: uuidv7(),
    mutationId: uuidv7(),
    cart,
    expectedQuote: quote,
    payment: "cash-on-delivery" as const,
  };
  const results = await Promise.all([store.place(token, request), store.place(token, request)]);
  assert.deepEqual(results[0], results[1]);
  assert.equal((await merchant.orders()).total, 1);
  assert.equal((await store.orders(token)).total, 1);
  await store.saveProfile(token, uuidv7(), { name: "Changed", address: "Different address" });
  const restored=(await store.order(token,request.id)).order;
  assert.ok(restored.recipient);
  assert.equal(restored.recipient.name,"Demo buyer");
  assert.equal(restored.recipient.stateCode,10);
  assert.equal((await merchant.orders({ search: "missing" })).total, 0);
  await store.logout(token);
  await assert.rejects(() => store.profile(token));
});
test("demo minimum order, delivery and disabled-store states remain reviewable", async () => {
  const { preview, merchant } = fixture();
  let settings = await merchant.settings();
  const store = preview.storefront(settings.values.slug);
  const item = (await store.catalogue()).items[0]!;
  const cart = { lines: [{ itemId: item.id, qtyMilli: 1000 }] };
  settings = await merchant.saveSettings({
    mutationId: uuidv7(),
    baseVersion: settings.version,
    values: { ...settings.values, minimumOrderPaise: 30000 },
  });
  await assert.rejects(() => store.quote(cart));
  settings = await merchant.saveSettings({
    mutationId: uuidv7(),
    baseVersion: settings.version,
    values: { ...settings.values, minimumOrderPaise: 0, deliveryChargePaise: 500 },
  });
  assert.equal((await store.quote(cart)).deliveryPaise, 500);
  await merchant.saveSettings({
    mutationId: uuidv7(),
    baseVersion: settings.version,
    values: { ...settings.values, enabled: false },
  });
  await assert.rejects(() => store.catalogue());
});
test('quotation delete is persistent, replay-safe and retains actual version history', async () => {
  const { preview, storage, merchant } = fixture();
  const settings = await merchant.settings(), store = preview.storefront(settings.values.slug);
  const item = (await store.catalogue()).items[0]!;
  const cart = { lines: [{ itemId: item.id, qtyMilli: 1000 }] };
  const challenge = await store.requestOtp('+919000000002');
  const { token } = await store.verifyOtp(challenge.challengeId, '123456');
  await store.saveProfile(token, uuidv7(), { name: 'History buyer', address: 'Sample address' });
  const request = { id: uuidv7(), mutationId: uuidv7(), cart, expectedQuote: await store.quote(cart), payment: 'cash-on-delivery' as const };
  const { order } = await store.place(token, request);
  const before = await merchant.history(order.id);
  assert.equal(before.entries.length, 1); assert.equal(before.entries[0]?.action, 'created');
  const other = preview.merchant('other-business', 'Other store');
  await assert.rejects(() => other.deleteOrder({ id: order.id, mutationId: uuidv7() }));
  const deletion = { id: order.id, mutationId: uuidv7() };
  await Promise.all([merchant.deleteOrder(deletion), merchant.deleteOrder(deletion)]);
  assert.equal((await merchant.orders()).total, 0);
  await assert.rejects(() => merchant.order(order.id));
  const history = await merchant.history(order.id);
  assert.equal(history.deleted, true); assert.deepEqual(history.entries.map(entry => entry.action), ['created', 'deleted']);
  assert.deepEqual(history.order, order);
  await merchant.deleteOrder({ ...deletion, mutationId: uuidv7() });
  assert.deepEqual(await merchant.history(order.id), history);
  assert.deepEqual(await createOnlineOrdersPreview(storage).merchant('demo', 'UI preview store').history(order.id), history);
  assert.deepEqual((await store.place(token, request)).order, order);
  assert.equal((await merchant.orders()).total, 0, 'a checkout retry cannot resurrect a deleted quotation');
  assert.equal((await store.orders(token)).total, 0, 'deleted quotations are hidden from customer Past Orders');
  await assert.rejects(() => store.order(token, order.id), /not found/);
  const reopenedStore = createOnlineOrdersPreview(storage).storefront(settings.values.slug);
  assert.equal((await reopenedStore.orders(token)).total, 0);
  await assert.rejects(() => reopenedStore.order(token, order.id), /not found/);
});
