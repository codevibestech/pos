import assert from "node:assert/strict";
import { test } from "node:test";
import * as c from "@pos/contracts";
import { buildOpenApiDocument } from "./openapi.ts";

test("Online Orders Swagger examples validate against the endpoint contracts", () => {
  const paths = buildOpenApiDocument().paths;
  const workflow = [
    [
      "/storefronts/{slug}/auth/register",
      "post",
      "201",
      c.shopperRegisterSchema,
      c.shopperSessionSchema,
    ],
    ["/storefronts/{slug}/auth/login", "post", "200", c.shopperLoginSchema, c.shopperSessionSchema],
    ["/storefronts/{slug}/profile", "get", "200", null, c.onlineShopperProfileResponseSchema],
    ["/storefronts/{slug}/profile", "put", "200", c.saveOnlineShopperProfileSchema, c.onlineShopperProfileResponseSchema],
    [
      "/storefronts/{slug}/checkout/quote",
      "post",
      "200",
      c.onlineCheckoutSchema,
      c.onlineQuoteResponseSchema,
    ],
    [
      "/storefronts/{slug}/orders",
      "post",
      "201",
      c.onlineOrderSubmitSchema,
      c.onlineOrderSubmitResponseSchema,
    ],
    ["/storefronts/{slug}/orders", "get", "200", null, c.shopperOrdersResponseSchema],
    ["/storefronts/{slug}/orders/{id}", "get", "200", null, c.onlineOrderSubmitResponseSchema],
    ["/online-orders", "get", "200", null, c.merchantOnlineOrdersResponseSchema],
    ["/online-orders/{id}", "get", "200", null, c.onlineOrderDetailResponseSchema],
    [
      "/online-orders/{id}/cancel",
      "post",
      "200",
      c.onlineOrderCancelSchema,
      c.onlineOrderDetailResponseSchema,
    ],
    [
      "/online-orders/{id}/invoice-preview",
      "post",
      "200",
      c.onlineInvoicePreviewSchema,
      c.onlineInvoicePreviewResponseSchema,
    ],
    [
      "/online-orders/{id}/invoice",
      "post",
      "201",
      c.onlineInvoiceSubmitSchema,
      c.onlineInvoiceResponseSchema,
    ],
  ] as const;
  for (const [path, method, status, input, output] of workflow) {
    const operation = paths?.[path]?.[method];
    assert.ok(operation, path);
    assert.ok(operation.summary && operation.description, path);
    if (input) {
      const request = operation.requestBody;
      assert.ok(request && "content" in request && request.required);
      const examples = Object.values(request.content["application/json"]?.examples ?? {});
      assert.ok(examples.length);
      for (const example of examples) {
        assert.ok(example && typeof example === "object" && "value" in example);
        input.parse(example.value);
      }
    }
    const response = operation.responses?.[status];
    assert.ok(response && "content" in response);
    const examples = Object.values(response.content?.["application/json"]?.examples ?? {});
    assert.ok(examples.length);
    for (const example of examples) {
      assert.ok(example && typeof example === "object" && "value" in example);
      output.parse(example.value);
    }
    for (const [statusCode, error] of Object.entries(operation.responses ?? {})) {
      if (!statusCode.startsWith("4") && !statusCode.startsWith("5")) continue;
      if (!error || !("content" in error)) continue;
      for (const example of Object.values(error.content?.["application/json"]?.examples ?? {})) {
        assert.ok(example && typeof example === "object" && "value" in example);
        c.errorResponseSchema.parse(example.value);
      }
    }
  }
  assert.deepEqual(paths?.["/storefronts/{slug}/checkout/quote"]?.post?.security, [
    { shopperBearer: [] },
  ]);
  assert.deepEqual(paths?.["/storefronts/{slug}/profile"]?.get?.security, [
    { shopperBearer: [] },
  ]);
  assert.deepEqual(paths?.["/storefronts/{slug}/profile"]?.put?.security, [
    { shopperBearer: [] },
  ]);
  const history = paths?.["/storefronts/{slug}/orders"]?.get;
  assert.deepEqual(history?.security, [{ shopperBearer: [] }]);
  const pagination =
    history?.parameters?.filter((parameter) => "in" in parameter && parameter.in === "query") ?? [];
  assert.deepEqual(
    pagination.map((parameter) => ("name" in parameter ? parameter.name : "")),
    ["page", "perPage"],
  );
  assert.deepEqual(paths?.["/online-orders"]?.get?.security, [{ bearerAuth: [] }]);
});
