import assert from "node:assert/strict";
import { test } from "node:test";
import { transactionsQuerySchema, transactionListSummarySchema } from "./transactions.ts";

test("transaction discovery has bounded literal search and explicit boolean/sort inputs", () => {
  assert.deepEqual(transactionsQuerySchema.parse({}), {
    page: 1,
    perPage: 25,
    sortBy: "date",
    sortDirection: "desc",
  });
  assert.equal(
    transactionsQuerySchema.parse({ search: "  100%_  ", overdue: "false" }).search,
    "100%_",
  );
  for (const query of [
    { search: " " },
    { search: "a".repeat(121) },
    { overdue: true },
    { overdue: "yes" },
    { sortBy: "arbitrary" },
    { sortDirection: "ASC" },
    { status: "unknown" },
    { startDate: "2026-05-02", endDate: "2026-05-01" },
    { businessId: "injected" },
  ])
    assert.equal(transactionsQuerySchema.safeParse(query).success, false);
});
test("list summaries reject unsafe aggregate money", () => {
  const zero = {
    activeCount: 0,
    cancelledCount: 0,
    totalPaise: 0,
    settledPaise: 0,
    remainingPaise: 0,
    overduePaise: 0,
    cancelledTotalPaise: 0,
  };
  assert.deepEqual(transactionListSummarySchema.parse(zero), zero);
  assert.equal(
    transactionListSummarySchema.safeParse({ ...zero, totalPaise: Number.MAX_SAFE_INTEGER + 1 })
      .success,
    false,
  );
});
