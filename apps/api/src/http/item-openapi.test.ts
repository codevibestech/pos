import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createItemSchema,
  updateItemSchema,
  deleteItemSchema,
  restoreItemSchema,
  itemActivityResponseSchema,
  itemBatchMutationSchema,
  itemBatchMutationResponseSchema,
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

test("item restore documents a valid request, response and recovery errors", () => {
  const restore = buildOpenApiDocument().paths?.["/items/{id}/restore"]?.post;
  assert.ok(restore);
  const body = restore.requestBody;
  assert.ok(body && "content" in body && body.required);
  restoreItemSchema.parse(body.content["application/json"]?.example);
  const response = restore.responses?.[200];
  assert.ok(response && "content" in response);
  const { item } = itemResponseSchema.parse(response.content?.["application/json"]?.example);
  assert.equal(item.deletedAt, null);
  for (const code of [400, 401, 403, 404, 409, 500, 503]) assert.ok(restore.responses?.[code]);
});

test("item activity and batch conversion Swagger examples validate against the live contracts", () => {
  const paths = buildOpenApiDocument().paths;
  const activity = paths?.["/items/{id}/activity"]?.get;
  assert.ok(activity?.responses[404]);
  const activityResponse = activity?.responses[200];
  assert.ok(activityResponse && "content" in activityResponse);
  const examples = activityResponse.content?.["application/json"]?.examples;
  assert.ok(examples);
  for (const example of Object.values(examples)) {
    assert.ok(example && typeof example === "object" && "value" in example);
    itemActivityResponseSchema.parse(example.value);
  }

  const conversion = paths?.["/inventory/batches"]?.post;
  const body = conversion?.requestBody;
  assert.ok(body && "content" in body);
  const input = itemBatchMutationSchema.parse(body.content["application/json"]?.example);
  assert.equal(input.action, "convert");
  const response = conversion?.responses[201];
  assert.ok(response && "content" in response);
  const result = itemBatchMutationResponseSchema.parse(response.content?.["application/json"]?.example);
  assert.equal(result.movements.reduce((total, row) => total + row.qtyMilli, 0), 0);
  assert.equal(result.batch.totalQtyMilli, 2000);
});
