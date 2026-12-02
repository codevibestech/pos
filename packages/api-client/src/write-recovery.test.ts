import { test } from "node:test";
import assert from "node:assert/strict";
import { definitiveWriteRejection } from "./write-recovery.ts";

test("write recovery distinguishes initial rejections from timeout, throttling and unknown outcomes", () => {
  for (const status of [400, 401, 403, 404, 409, 422])
    assert.equal(definitiveWriteRejection({ status }), true);
  for (const failure of [
    null,
    undefined,
    new Error("network"),
    { status: "409" },
    { status: 408 },
    { status: 429 },
    { status: 500 },
    { status: 503 },
  ])
    assert.equal(definitiveWriteRejection(failure), false);
});
