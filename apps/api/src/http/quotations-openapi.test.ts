import assert from "node:assert/strict";
import { test } from "node:test";
import * as c from "@pos/contracts";
import { buildOpenApiDocument } from "./openapi.ts";
import { quotationExampleCommands } from "./upload-openapi.ts";

test("Quotation Swagger documents every endpoint with examples that parse", () => {
  const paths = buildOpenApiDocument().paths;
  const workflow = [
    ["/quotations", "get", "200", null, c.quotationListResponseSchema],
    ["/quotations", "post", "201", c.createQuotationSchema, c.quotationSchema],
    ["/quotations/{quotationId}", "get", "200", null, c.quotationSchema],
    ["/quotations/{quotationId}", "patch", "200", c.updateQuotationSchema, c.quotationSchema],
    ["/quotations/{quotationId}/cancel", "post", "200", c.cancelQuotationSchema, c.quotationSchema],
    ["/quotations/{quotationId}/convert", "post", "200", c.convertQuotationSchema, c.quotationSchema],
  ] as const;
  for (const [path, method, status, input, output] of workflow) {
    const operation = paths?.[path]?.[method];
    assert.ok(operation?.summary && operation.description, path + " " + method);
    assert.deepEqual(operation.security, [{ bearerAuth: [] }]);
    if (input) {
      const body = operation.requestBody;
      assert.ok(body && "content" in body && body.required);
      input.parse(body.content["application/json"]?.example);
    }
    const response = operation.responses[status];
    assert.ok(response && "content" in response, path + " " + status);
    output.parse(response.content?.["application/json"]?.example);
    if (method !== "get") assert.ok(operation.responses["409"], path + " documents conflicts");
  }
  for (const command of quotationExampleCommands) assert.ok(c.isQuotationCommand(command.operation));
});
