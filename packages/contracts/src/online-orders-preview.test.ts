import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultStoreSettings,
  storeSettingsValuesSchema,
  storeSettingsFormSchema,
  storeSlugSchema,
  storeCartSchema,
  onlineOrdersQuerySchema,
  storeOtpVerifySchema,
  shopperProfileSchema,
  shopperProfileFormSchema,
  formatShopperDeliveryAddress,
} from "./online-orders-preview.ts";
const id = "01942fbd-8651-7000-8000-000000000001";

test('delivery state is validated on edits while legacy profiles remain readable', () => {
  const legacy = { name: 'Preview shopper', address: 'Sample address' };
  assert.equal(shopperProfileSchema.safeParse(legacy).success, true);
  assert.equal(formatShopperDeliveryAddress(legacy), 'Sample address');
  const missing = shopperProfileFormSchema.safeParse(legacy);
  assert.equal(missing.success, false);
  if (!missing.success) assert.deepEqual(missing.error.issues[0]?.path, ['stateCode']);
  assert.equal(shopperProfileFormSchema.safeParse({ ...legacy, stateCode: 99 }).success, false);
  const saved = shopperProfileFormSchema.parse({ ...legacy, stateCode: 10 });
  assert.equal(formatShopperDeliveryAddress(saved), 'Sample address, Bihar');
});
test('free-delivery minimum must be positive when enabled while legacy previews remain readable', () => {
  const values = { ...defaultStoreSettings('my_store'), freeDeliveryEnabled: true };
  assert.equal(storeSettingsValuesSchema.safeParse(values).success, true);
  const result = storeSettingsFormSchema.safeParse(values);
  assert.equal(result.success, false);
  if (!result.success) assert.equal(result.error.issues[0]?.path[0], 'freeDeliveryMinimumPaise');
  assert.equal(storeSettingsFormSchema.safeParse({ ...values, freeDeliveryMinimumPaise: 1 }).success, true);
});
test("store URLs and settings reject unsupported and unsafe inputs", () => {
  const values = defaultStoreSettings("my_store");
  assert.equal(values.enabled, false);
  for (const slug of ["../store", "UPPER", "a/b", "aa", "x?admin=1"])
    assert.equal(storeSlugSchema.safeParse(slug).success, false);
  for (const override of [
    { minimumOrderPaise: -1 },
    { deliveryChargePaise: 1.5 },
    { minimumOrderPaise: Number.MAX_SAFE_INTEGER },
    { phone: "9876543210" },
    { unknown: true },
  ])
    assert.equal(storeSettingsValuesSchema.safeParse({ ...values, ...override }).success, false);
});
test("cart validation blocks duplicate lines, unsafe quantities and injected prices", () => {
  assert.equal(
    storeCartSchema.safeParse({ lines: [{ itemId: id, qtyMilli: 1000 }] }).success,
    true,
  );
  for (const lines of [
    [],
    [{ itemId: id, qtyMilli: 0 }],
    [{ itemId: id, qtyMilli: 1.2 }],
    [{ itemId: id, qtyMilli: 1000, ratePaise: 1 }],
    [
      { itemId: id, qtyMilli: 1000 },
      { itemId: id, qtyMilli: 1000 },
    ],
  ])
    assert.equal(storeCartSchema.safeParse({ lines }).success, false);
});
test("order search validates real date ranges, bounded pages and OTP length", () => {
  assert.equal(onlineOrdersQuerySchema.safeParse({ startDate: "2026-02-30" }).success, false);
  assert.equal(
    onlineOrdersQuerySchema.safeParse({ startDate: "2026-12-01", endDate: "2026-11-01" }).success,
    false,
  );
  assert.equal(onlineOrdersQuerySchema.safeParse({ perPage: 101 }).success, false);
  assert.equal(storeOtpVerifySchema.safeParse({ challengeId: id, code: "123456" }).success, true);
  assert.equal(storeOtpVerifySchema.safeParse({ challengeId: id, code: "12345a" }).success, false);
});
