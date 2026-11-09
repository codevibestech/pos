import { test } from "node:test";
import assert from "node:assert/strict";
import {
  apiPath, apiRoutes, openApiPath, businessRegistrationIssue, phoneSchema, normalizeLoginPhone,
  passwordSchema, loginPasswordSchema, otpCodeSchema, registerSchema, loginSchema,
  createBusinessSchema, stateCodeInputSchema, sessionResponseSchema, createItemSchema, pullQuerySchema, MAX_PULL,
} from "./index.ts";

test("form and server validators use the same canonical phone/password/OTP rules", () => {
  const phone = normalizeLoginPhone("9876543210");
  assert.equal(phone, "+919876543210"); assert.equal(phoneSchema.parse(phone), phone);
  const business = { id: "01900000-0000-7000-8000-000000000001", name: "Shop" };
  const registration = { phone, code: "123456", business };
  assert.equal(registerSchema.safeParse({ ...registration, password: "a".repeat(7) }).success, false);
  assert.ok(passwordSchema.safeParse("a".repeat(8)).success);
  assert.ok(registerSchema.safeParse({ ...registration, password: "a".repeat(8) }).success);
  assert.equal(registerSchema.safeParse({ ...registration, code: undefined, password: "abcdefgh" }).success, false);
  assert.equal(registerSchema.safeParse({ ...registration, business: undefined, password: "abcdefgh" }).success, false);
  assert.equal(registerSchema.safeParse({ ...registration, business: { ...business, name: "  " }, password: "abcdefgh" }).success, false);
  assert.ok(loginPasswordSchema.safeParse("x").success);
  assert.ok(loginSchema.safeParse({ phone, password: "x" }).success);
  assert.equal(registerSchema.safeParse({ ...registration, password: "a".repeat(129) }).success, false);
  assert.equal(phoneSchema.safeParse("9876543210").success, false);
  assert.ok(otpCodeSchema.safeParse("012345").success);
  assert.equal(otpCodeSchema.safeParse("12345").success, false);
  assert.equal(stateCodeInputSchema.parse("29"), 29);
  for (const input of ["", "0", "100", "1e1"]) assert.equal(stateCodeInputSchema.safeParse(input).success, false);
});
test("GST consistency works for a full form or a merged partial patch", () => {
  assert.equal(businessRegistrationIssue({ gstRegistered: null, gstin: null }), null);
  assert.equal(businessRegistrationIssue({ gstRegistered: null, gstin: "legacy" }), null);
  assert.equal(businessRegistrationIssue({ gstRegistered: true, gstin: "29ABCDE1234F1Z5" }), null);
  assert.ok(businessRegistrationIssue({ gstRegistered: true, gstin: null }));
  assert.ok(businessRegistrationIssue({ gstRegistered: false, gstin: "29ABCDE1234F1Z5" }));
  assert.equal(businessRegistrationIssue({ gstRegistered: false, gstin: null }), null);
});
test("wire responses and request defaults remain explicit", () => {
  assert.ok(sessionResponseSchema.safeParse({ accessToken: "access", refreshToken: "refresh", expiresIn: 3600,
    businessId: null, businesses: [], deviceId: null, counterCode: null }).success);
  const item = createItemSchema.parse({ id: "019f0000-0000-7000-8000-000000000001", name: "Example" });
  assert.equal(item.unit, "PCS"); assert.equal(item.priceIsInclusive, false);
  assert.deepEqual(pullQuerySchema.parse({}), { since: 0, limit: MAX_PULL });
  assert.equal(pullQuerySchema.safeParse({ limit: MAX_PULL + 1 }).success, false);
  assert.equal(apiPath(apiRoutes.businesses, "current"), "/businesses/current");
  assert.equal(apiPath(apiRoutes.items, "collection"), "/items");
  assert.equal(openApiPath(apiRoutes.items, "byId"), "/items/{id}");
});

 test("business creation permits omitted state but validates any supplied jurisdiction", () => {
   const input = { id: "01900000-0000-7000-8000-000000000001", name: "No state yet" };
   const parsed = createBusinessSchema.parse(input);
   assert.equal(Object.hasOwn(parsed, "stateCode"), false);
   assert.equal(createBusinessSchema.parse({ ...input, stateCode: 29 }).stateCode, 29);
   for (const stateCode of [0, 100, "29", null]) assert.equal(createBusinessSchema.safeParse({ ...input, stateCode }).success, false);
 });
