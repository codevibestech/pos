import assert from "node:assert/strict";
import { test } from "node:test";
import { reviseInvoiceSchema, invoiceHistoryQuerySchema, transactionPath } from "./index.ts";
const id = "01900000-0000-7000-8000-000000000001";
const request = {
  id,
  mutationId: id,
  baseVersion: 1,
  effectiveDate: "2026-05-02",
  reason: "Correct quantity",
  invoice: {
    supplyType: "intra",
    lines: [{ id, itemId: id, qtyMilli: 1000, ratePaise: 100, gstRateBp: 0 }],
  },
};
test("invoice revisions preserve immutable identity and require bounded reason/version/date", () => {
  assert.ok(reviseInvoiceSchema.safeParse(request).success);
  for (const patch of [
    { baseVersion: 0 },
    { baseVersion: 1000000 },
    { reason: " " },
    { effectiveDate: "2026-02-30" },
    { businessId: id },
    { actorId: id },
  ])
    assert.equal(reviseInvoiceSchema.safeParse({ ...request, ...patch }).success, false);
  for (const key of ["partyId", "number", "date", "kind", "id", "payments", "version"])
    assert.equal(
      reviseInvoiceSchema.safeParse({
        ...request,
        invoice: { ...request.invoice, [key]: key === "payments" ? [] : id },
      }).success,
      false,
    );
  assert.equal(transactionPath(id, "revisions"), `/transactions/${id}/revisions`);
  assert.deepEqual(invoiceHistoryQuerySchema.parse({}), { page: 1, perPage: 25 });
  assert.equal(invoiceHistoryQuerySchema.safeParse({ perPage: 101 }).success, false);
});
