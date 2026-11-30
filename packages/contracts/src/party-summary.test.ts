import assert from "node:assert/strict";
import { test } from "node:test";
import {
  partiesQuerySchema,
  partySummaryQuerySchema,
  partySummaryResponseSchema,
} from "./parties.ts";

test("party summary rejects table filters and accepts only a valid financial date", () => {
  assert.deepEqual(partySummaryQuerySchema.parse({}), {});
  assert.equal(partySummaryQuerySchema.parse({ asOfDate: "2024-02-29" }).asOfDate, "2024-02-29");
  for (const input of [
    { asOfDate: "2026-02-30" },
    { asOfDate: "0000-01-01" },
    { page: 1 },
    { search: "name" },
    { includeArchived: "true" },
    { businessId: "other" },
  ])
    assert.equal(partySummaryQuerySchema.safeParse(input).success, false);
  const summary = {
    scope: "active-parties",
    asOfDate: "2026-11-30",
    totalParties: 3,
    toCollectPaise: 100,
    toPayPaise: 200,
    overdueReceivablePaise: 0,
    overduePayablePaise: 0,
  };
  assert.ok(partySummaryResponseSchema.safeParse(summary).success);
  for (const patch of [
    { toPayPaise: -1 },
    { toCollectPaise: 0.5 },
    { totalParties: Number.MAX_SAFE_INTEGER + 1 },
    { toCollectPaise: Number.MAX_SAFE_INTEGER + 1 },
  ])
    assert.equal(partySummaryResponseSchema.safeParse({ ...summary, ...patch }).success, false);
});

test("balance direction and sorting compose with pagination without forcing response balances", () => {
  const query = partiesQuerySchema.parse({
    page: "2",
    perPage: "1",
    balanceDirection: "pay",
    sortBy: "balance",
    sortOrder: "desc",
  });
  assert.equal(query.page, 2);
  assert.equal(query.perPage, 1);
  assert.equal(query.includeBalance, undefined);
  for (const patch of [
    { balanceDirection: "customer" },
    { sortBy: "amount" },
    { asOfDate: "2026-02-30" },
  ])
    assert.equal(partiesQuerySchema.safeParse(patch).success, false);
});
