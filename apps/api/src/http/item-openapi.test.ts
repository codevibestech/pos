import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createItemSchema,
  updateItemSchema,
  deleteItemSchema,
  itemResponseSchema,
  inventorySearchQuerySchema,
  inventorySearchResponseSchema,
} from "@pos/contracts";
import { buildOpenApiDocument } from "./openapi.ts";

test("item Swagger examples match shared inputs and advertise safe versioned writes", () => {
  const spec = buildOpenApiDocument();
  const items = spec.paths?.["/items"];
  const item = spec.paths?.["/items/{id}"];
  assert.ok(items?.post && item?.patch && item.delete);
  for (const [operation, schema] of [
    [items.post, createItemSchema],
    [item.patch, updateItemSchema],
  ] as const) {
    assert.match(operation.description ?? "", /current owner/);
    assert.match(operation.description ?? "", /original mutationId/);
    assert.ok(operation.responses?.["503"]);
    const body = operation.requestBody;
    assert.ok(body && "content" in body);
    const media = body.content["application/json"]!;
    assert.ok(media.examples);
    for (const example of Object.values(media.examples)) {
      assert.ok(example && typeof example === "object" && "value" in example);
      assert.ok(schema.safeParse(example.value).success, JSON.stringify(example.value));
    }
    const response = operation.responses?.[operation === items.post ? "201" : "200"];
    assert.ok(response && "content" in response && response.content);
    const result = response.content["application/json"]!;
    assert.ok(
      !(result.example !== undefined && result.examples),
      "OpenAPI media must not combine example and examples",
    );
    if (result.example !== undefined)
      assert.ok(itemResponseSchema.safeParse(result.example).success);
    for (const example of Object.values(result.examples ?? {})) {
      assert.ok(example && typeof example === "object" && "value" in example);
      assert.ok(itemResponseSchema.safeParse(example.value).success);
    }
  }
  const body = item.delete.requestBody;
  assert.ok(body && "content" in body && body.required);
  const media = body.content["application/json"]!;
  assert.ok(deleteItemSchema.safeParse(media.example).success);
  assert.ok(media.schema && "required" in media.schema);
  assert.ok(media.schema.required?.includes("baseVersion"));
  assert.ok(item.delete.responses?.["204"]);
  assert.match(item.delete.description ?? "", /bodyless DELETE/);
});

test("inventory search Swagger parameters and examples match the shared contract", () => {
  const route = buildOpenApiDocument().paths?.["/inventory/items/search"]?.get;
  assert.ok(route);
  const params = (route.parameters ?? []).flatMap((parameter) =>
    "name" in parameter ? [parameter.name] : [],
  );
  assert.deepEqual(params.sort(), Object.keys(inventorySearchQuerySchema.shape).sort());
  const response = route.responses?.[200];
  assert.ok(response && "content" in response);
  const media = response.content?.["application/json"];
  assert.ok(media?.examples);
  for (const example of Object.values(media.examples)) {
    assert.ok(example && typeof example === "object" && "value" in example);
    inventorySearchResponseSchema.parse(example.value);
  }
});
