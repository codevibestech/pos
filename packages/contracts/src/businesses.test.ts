import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { businessCatalogs } from "./businesses.catalogs.ts";
import { patchBusinessSchema } from "./businesses.ts";

const patch = (changes: unknown) => ({ mutationId: randomUUID(), baseVersion: 1, changes });

test("profile patches distinguish omission, clearing, normalization and replacement arrays", () => {
  const result = patchBusinessSchema.parse(patch({ name: "  Shop  ", email: null,
    pincode: "001234", panNumber: "abcde1234f", businessTypes: [] }));
  assert.deepEqual(result.changes, { name: "Shop", email: null, pincode: "001234", panNumber: "ABCDE1234F", businessTypes: [] });
  assert.ok(!Object.hasOwn(result.changes, "phone"));
});

test("profile patch rejects unknown, immutable, empty and oversized data", () => {
  for (const changes of [{}, { businessId: randomUUID() }, { userId: randomUUID() }, { version: 4 },
    { name: "   " }, { name: null }, { email: "invalid" }, { phone: "12" }, { city: "a".repeat(121) },
    { billingAddress: "a".repeat(2001) }, { pincode: 123456 }, { pincode: "12345" }, { panNumber: "1234567890" },
    { gstin: "!".repeat(15) }, { industryType: "unknown" }, { registrationType: "unknown" },
    { businessTypes: ["retailer", "retailer"] }, { businessTypes: ["unknown"] },
    { customFields: Array.from({ length: 21 }, () => ({ id: randomUUID(), label: "Label", value: "value" })) },
    { customFields: [{ id: randomUUID(), label: "  ", value: "v" }] },
    { customFields: [{ id: randomUUID(), label: "L", value: "a".repeat(201) }] },
  ]) assert.equal(patchBusinessSchema.safeParse(patch(changes)).success, false, JSON.stringify(changes));
  const id = randomUUID();
  assert.equal(patchBusinessSchema.safeParse(patch({ customFields: [
    { id, label: "A", value: "1" }, { id, label: "B", value: "2" },
  ] })).success, false);
  assert.equal(patchBusinessSchema.safeParse({ ...patch({ city: null }), businessId: randomUUID() }).success, false);
  assert.equal(patchBusinessSchema.safeParse({ ...patch({ city: null }), baseVersion: 2_147_483_647 }).success, false);
});

test("each published catalog ID is accepted and unique", () => {
  for (const [key, choices] of [["businessTypes", businessCatalogs.businessTypes],
    ["industryType", businessCatalogs.industryTypes], ["registrationType", businessCatalogs.registrationTypes]] as const) {
    assert.equal(new Set(choices.map((choice) => choice.id)).size, choices.length);
    for (const choice of choices) {
      assert.ok(choice.label);
      assert.ok(patchBusinessSchema.safeParse(patch({ [key]: key === "businessTypes" ? [choice.id] : choice.id })).success);
    }
  }
});
