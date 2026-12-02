import assert from "node:assert/strict";
import { test } from "node:test";
import { partySummaryResponseSchema, partiesResponseSchema } from "@pos/contracts";
import { buildOpenApiDocument } from "./openapi.ts";

test("party list and summary Swagger examples match actual shared contracts", () => {
  const spec = buildOpenApiDocument();
  for (const [path, schema] of [
    ["/parties", partiesResponseSchema],
    ["/parties/summary", partySummaryResponseSchema],
  ] as const) {
    const route = spec.paths?.[path]?.get;
    assert.ok(route);
    assert.match(route.description ?? "", /pagination|page/);
    const response = route.responses?.[200];
    assert.ok(response && "content" in response && response.content);
    const media = response.content["application/json"];
    assert.ok(media?.examples);
    for (const example of Object.values(media.examples)) {
      assert.ok(example && typeof example === "object" && "value" in example);
      assert.ok(schema.safeParse(example.value).success, JSON.stringify(example.value));
    }
  }
});
