import assert from "node:assert/strict";
import { test } from "node:test";
import * as c from "@pos/contracts";
import { buildOpenApiDocument } from "./openapi.ts";

test("Staff Swagger documents owner endpoints and usable examples", () => {
  const paths = buildOpenApiDocument().paths;
  const workflow = [
    ["/staff", "get", "200", null, c.staffListResponseSchema],
    ["/staff", "post", "201", c.createStaffSchema, c.staffMemberSchema],
    ["/staff/{staffId}", "get", "200", null, c.staffMemberSchema],
    ["/staff/{staffId}", "patch", "200", c.updateStaffSchema, c.staffMemberSchema],
    ["/staff/daily-attendance", "get", "200", null, c.staffDailyResponseSchema],
    ["/staff/{staffId}/attendance", "get", "200", null, c.staffAttendanceResponseSchema],
    [
      "/staff/{staffId}/attendance/{date}",
      "put",
      "200",
      c.putStaffAttendanceSchema,
      c.staffAttendanceEntrySchema,
    ],
    ["/staff/attendance-settings", "get", "200", null, c.staffSettingsResponseSchema],
    [
      "/staff/attendance-settings",
      "put",
      "200",
      c.putStaffSettingsSchema,
      c.staffSettingsResponseSchema,
    ],
  ] as const;
  for (const [path, method, status, input, output] of workflow) {
    const operation = paths?.[path]?.[method];
    assert.ok(operation?.summary && operation.description, path);
    assert.deepEqual(operation.security, [{ bearerAuth: [] }]);
    if (input) {
      const body = operation.requestBody;
      assert.ok(body && "content" in body && body.required);
      const json = body.content["application/json"];
      assert.ok(json);
      if (json.examples) {
        for (const example of Object.values(json.examples)) {
          assert.ok(example && typeof example === "object" && "value" in example);
          input.parse(example.value);
        }
      } else input.parse(json.example);
    }
    const success = operation.responses[status];
    assert.ok(success && "content" in success);
    const json = success.content?.["application/json"];
    if (json?.examples) {
      for (const example of Object.values(json.examples)) {
        assert.ok(example && typeof example === "object" && "value" in example);
        output.parse(example.value);
      }
    } else output.parse(json?.example);
    for (const [code, failure] of Object.entries(operation.responses)) {
      if (Number(code) < 400 || !("content" in failure)) continue;
      const error = failure.content?.["application/json"];
      if (error?.examples) {
        for (const example of Object.values(error.examples)) {
          assert.ok(example && typeof example === "object" && "value" in example);
          c.errorResponseSchema.parse(example.value);
        }
      } else c.errorResponseSchema.parse(error?.example);
    }
  }
});
