import assert from "node:assert/strict";
import { test } from "node:test";
import type { Request, Response } from "express";
import { errorHandler, conflict } from "./errors.ts";

test("connection loss returns an honest retryable result without exposing driver data or rerunning work", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  for (const error of [
    Object.assign(new Error("private query and credentials"), { code: "ECONNRESET" }),
    new Error("Connection terminated unexpectedly"),
    new Error("query failed", { cause: { code: "57P01", message: "secret DSN" } }),
  ]) {
    let status = 0;
    let body: unknown;
    const response = {
      status(value: number) {
        status = value;
        return this;
      },
      json(value: unknown) {
        body = value;
        return this;
      },
    };
    await errorHandler(error, {} as Request, response as Response, () => {
      throw new Error("Unexpected retry");
    });
    assert.equal(status, 503);
    assert.match(JSON.stringify(body), /database_unavailable/);
    assert.match(JSON.stringify(body), /original mutationId/);
    assert.doesNotMatch(
      JSON.stringify(body) + JSON.stringify(log.mock.calls.map((c) => c.arguments)),
      /private query|credentials|secret DSN/,
    );
  }
});
test("business conflicts and unrelated failures are not converted to connection retries", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const [error, expected] of [
    [conflict("Changed"), 409],
    [Object.assign(new Error("constraint"), { code: "23505" }), 500],
    [new Error("programming bug"), 500],
  ] as const) {
    let status = 0;
    const response = {
      status(value: number) {
        status = value;
        return this;
      },
      json() {
        return this;
      },
    };
    await errorHandler(error, {} as Request, response as Response, () => {});
    assert.equal(status, expected);
  }
});
