import assert from "node:assert/strict";
import { test } from "node:test";
import { createItemSchema, MAIN_GODOWN } from "@pos/contracts";
import {
  createApiClient,
  createInventoryWorkspaceRequest,
  runInventoryWorkspaceOperation,
} from "./index.ts";

function client(fetch: typeof globalThis.fetch) {
  return createApiClient({
    baseUrl: "https://example.test",
    fetch,
    tokens: {
      getAccessToken: async () => "test-access",
      getRefreshToken: async () => null,
      saveTokens: async () => {},
      clearTokens: async () => {},
    },
  });
}

const itemId = "01900000-0000-7000-8000-000000000001";
const main = { id: MAIN_GODOWN, name: "Main Godown", address: "", version: 1, archived: false };

test("inventory workspace permits member reads and rejects non-owner writes and unknown operations before transport", async () => {
  const paths: string[] = [];
  const api = client(async (url) => {
    paths.push(new URL(String(url)).pathname);
    return Response.json({ godowns: [main] });
  });
  const member = createInventoryWorkspaceRequest((operation, args) =>
    runInventoryWorkspaceOperation(api, false, operation, args),
  );
  assert.deepEqual(await member("listGodowns"), { godowns: [main] });
  await assert.rejects(member("removeItem", itemId, { baseVersion: 1 }), { status: 403 });
  await assert.rejects(runInventoryWorkspaceOperation(api, true, "toString", []), { status: 400 });
  assert.deepEqual(paths, ["/inventory/godowns"]);
});

test("retry after an unconfirmed opening-stock write keeps the item ID and reuses the exact opening request", async () => {
  const input = {
    id: itemId,
    mutationId: "01900000-0000-7000-8000-000000000002",
    name: "Test product",
  };
  const stamp = "2026-11-12T00:00:00Z";
  const item = {
    ...createItemSchema.omit({ mutationId: true }).parse(input),
    businessId: itemId,
    createdAt: stamp,
    updatedAt: stamp,
    deletedAt: null,
    version: 1,
    hsn: null,
    priceIsInclusive: 0,
    lowStockAtMilli: null,
  };
  const opening = {
    itemId,
    godownId: MAIN_GODOWN,
    date: "2026-11-12",
    mutationId: itemId,
    qtyMilli: 1000,
  };
  const attempts: unknown[] = [];
  let creates = 0;
  const api = client(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path === "/inventory/items")
      return Response.json({
        lowStockCount: 0,
        items: creates ? [{ ...item, stockQtyMilli: 1000, lowStock: false }] : [],
      });
    if (path === "/items" && init?.method === "POST") {
      creates++;
      return Response.json({ item });
    }
    assert.equal(path, "/inventory/opening-stock");
    attempts.push(JSON.parse(String(init?.body)));
    if (attempts.length === 1) throw new Error("Connection closed after posting");
    return Response.json({ movements: [] });
  });
  const owner = createInventoryWorkspaceRequest((operation, args) =>
    runInventoryWorkspaceOperation(api, true, operation, args),
  );
  await assert.rejects(
    owner("createItem", input, undefined, [opening]),
    /Opening stock is incomplete or unconfirmed/,
  );
  await owner("createItem", input, undefined, [opening]);
  assert.equal(creates, 1);
  assert.deepEqual(attempts, [
    { ...opening, note: "" },
    { ...opening, note: "" },
  ]);
});

test("item deletion preserves the displayed version and retry key and does not hide server errors", async () => {
  const request = { baseVersion: 3, mutationId: itemId };
  const bodies: unknown[] = [];
  let attempt = 0;
  const api = client(async (url, init) => {
    assert.equal(new URL(String(url)).pathname, "/items/" + itemId);
    assert.equal(init?.method, "DELETE");
    bodies.push(JSON.parse(String(init?.body)));
    attempt++;
    if (attempt === 1) throw new Error("Response lost after commit");
    if (attempt === 3)
      return Response.json(
        { error: { code: "conflict", message: "Item changed" } },
        { status: 409 },
      );
    if (attempt === 4)
      return Response.json(
        { error: { code: "not_found", message: "Item not found" } },
        { status: 404 },
      );
    return new Response(null, { status: 204 });
  });
  const owner = createInventoryWorkspaceRequest((operation, args) =>
    runInventoryWorkspaceOperation(api, true, operation, args),
  );
  await assert.rejects(owner("removeItem", itemId, request), /Response lost/);
  await owner("removeItem", itemId, request);
  await assert.rejects(owner("removeItem", itemId, request), { status: 409 });
  await assert.rejects(owner("removeItem", itemId, request), { status: 404 });
  assert.deepEqual(bodies, Array(4).fill(request));
});
