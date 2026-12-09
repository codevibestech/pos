import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { desktopOnlineStoreRequestSchema, onlineStoreCacheKey } from "./online-orders-desktop.ts";

const scope = { userId: randomUUID(), businessId: randomUUID() };
test("desktop online-store bridge accepts named cached reads and routes writes through recovery", () => {
  const ok = (value: object) =>
    desktopOnlineStoreRequestSchema.safeParse({ scope, ...value }).success;
  assert.ok(ok({ action: "read", area: "onlineOrders", operation: "list", args: [{ limit: 25 }] }));
  assert.ok(ok({ action: "read", area: "onlineStore", operation: "current", args: [] }));
  // Writes and previews are never cached reads.
  assert.ok(!ok({ action: "read", area: "onlineOrders", operation: "invoice", args: [] }));
  assert.ok(!ok({ action: "read", area: "onlineStore", operation: "patch", args: [] }));
  const cancel = {
    kind: "cancel",
    id: randomUUID(),
    input: { mutationId: randomUUID(), baseVersion: 1, reason: "Out of stock" },
  };
  assert.ok(ok({ action: "write", attempt: cancel }));
  // Conversion carries no number: desktop main assigns the held series number.
  assert.ok(!ok({ action: "write", attempt: { kind: "invoice", id: randomUUID(), input: {} } }));
  assert.ok(
    !ok({ action: "convert", orderId: randomUUID(), request: { number: "INV/C1/2627/0001" } }),
  );
  assert.ok(ok({ action: "release", orderId: randomUUID() }));
  assert.ok(!ok({ action: "pending", extra: true }));
  assert.notEqual(
    onlineStoreCacheKey("onlineOrders", "list", [{ q: "a" }]),
    onlineStoreCacheKey("onlineOrders", "list", [{ q: "b" }]),
  );
});
