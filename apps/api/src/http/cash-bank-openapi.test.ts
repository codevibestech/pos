import assert from "node:assert/strict";
import { test } from "node:test";
import * as c from "@pos/contracts";
import { buildOpenApiDocument } from "./openapi.ts";

test("Cash & Bank Swagger documents every endpoint with examples that parse", () => {
  const paths = buildOpenApiDocument().paths;
  const workflow = [
    ["/cash-bank/summary", "get", "200", null, c.cashBankSummarySchema],
    ["/cash-bank/statement", "get", "200", null, c.cashBankStatementSchema],
    ["/cash-bank/entries", "post", "201", c.createCashBankEntrySchema, c.cashBankEntryResponseSchema],
  ] as const;
  for (const [path, method, status, input, output] of workflow) {
    const operation = paths?.[path]?.[method];
    assert.ok(operation?.summary && operation.description, path + " " + method);
    assert.deepEqual(operation.security, [{ bearerAuth: [] }]);
    if (input) {
      const body = operation.requestBody;
      assert.ok(body && "content" in body && body.required);
      input.parse(body.content["application/json"]?.example);
      assert.ok(operation.responses["409"], path + " documents conflicts");
    }
    const response = operation.responses[status];
    assert.ok(response && "content" in response, path + " " + status);
    output.parse(response.content?.["application/json"]?.example);
    for (const code of ["401", "403", "500", "503"]) assert.ok(operation.responses[code], path + " documents " + code);
  }
});
