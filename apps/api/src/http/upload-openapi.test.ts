import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOpenApiDocument } from "./openapi.ts";
import { uploadBatchSchema, uploadBatchResponseSchema, commandLookupSchema } from "@pos/contracts";

test("workspace upload Swagger documents typed operation payloads, identity, recovery and outcomes", () => {
  const document = buildOpenApiDocument();
  for (const [path, method, schema] of [
    ["/sync/push", "post", uploadBatchResponseSchema],
    ["/sync/commands/{mutationId}", "get", commandLookupSchema],
  ] as const) {
    const operation = document.paths?.[path]?.[method];
    assert.ok(operation?.summary && operation.description);
    assert.deepEqual(operation.security, [{ bearerAuth: [] }]);
    const response = operation.responses["200"];
    assert.ok(response && "content" in response);
    for (const example of Object.values(response.content?.["application/json"]?.examples ?? {})) {
      assert.ok(example && typeof example === "object" && "value" in example);
      schema.parse(example.value);
    }
    if (method === "post") {
      const body = operation.requestBody;
      assert.ok(body && "content" in body);
      const json = body.content["application/json"];
      assert.ok(json);
      for(const example of Object.values(json.examples??{})){assert.ok(example&&typeof example==='object'&&'value' in example);uploadBatchSchema.parse(example.value);}
      assert.match(JSON.stringify(json.schema), /godown.create/);
      assert.match(JSON.stringify(json.schema), /baseVersion/);
      assert.match(JSON.stringify(json.schema),/transaction.payment/);
      assert.match(JSON.stringify(json.schema),/issued/);
      assert.match(JSON.stringify(json.schema),/staff.attendance/);
      assert.match(JSON.stringify(json.schema),/enrolledOn/);
      assert.match(operation.description,/staffVersion:1/);
    }
  }
});
