import assert from "node:assert/strict";
import { test } from "node:test";
import {
  onlineStoreSettingsResponseSchema,
  patchOnlineStoreSchema,
  storefrontCatalogResponseSchema,
} from "@pos/contracts";
import { buildOpenApiDocument } from "./openapi.ts";

test("Online Store OpenAPI examples match the route schemas and authentication", () => {
  const spec = buildOpenApiDocument();
  const settings = spec.paths?.["/businesses/current/online-store"];
  const catalog = spec.paths?.["/storefronts/{slug}/catalog"]?.get;
  assert.ok(settings?.get && settings.patch && catalog);
  assert.deepEqual(settings.get.security, [{ bearerAuth: [] }]);
  assert.deepEqual(settings.patch.security, [{ bearerAuth: [] }]);
  assert.equal(catalog.security, undefined);

  const body = settings.patch.requestBody;
  assert.ok(body && "content" in body && body.required);
  const requests = Object.values(body.content["application/json"]?.examples ?? {});
  assert.equal(requests.length, 2);
  for (const example of requests) {
    assert.ok(example && typeof example === "object" && "value" in example);
    patchOnlineStoreSchema.parse(example.value);
  }

  for (const [operation, schema] of [
    [settings.get, onlineStoreSettingsResponseSchema],
    [settings.patch, onlineStoreSettingsResponseSchema],
    [catalog, storefrontCatalogResponseSchema],
  ] as const) {
    const response = operation.responses?.["200"];
    assert.ok(response && "content" in response);
    const examples = Object.values(response.content?.["application/json"]?.examples ?? {});
    assert.equal(examples.length, 2);
    for (const example of examples) {
      assert.ok(example && typeof example === "object" && "value" in example);
      schema.parse(example.value);
    }
  }
  assert.ok(settings.patch.responses?.["409"]);
  assert.ok(catalog.responses?.["404"]);
});
