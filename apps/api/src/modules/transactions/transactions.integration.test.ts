import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { ApiError, createApiClient, type TokenStorage } from "@pos/api-client";
import {
  errorResponseSchema,
  type CreateTransactionInput,
  type CreateTransactionPaymentInput,
} from "@pos/contracts";
import { and, eq, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { createLegacyTestAccount } from "../auth/test-accounts.ts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
test(
  "Transactions, returns, payments and derived balances over HTTP",
  { skip: !databaseUrl },
  async (t) => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.JWT_SECRET ??= "transaction-tests-at-least-32-character-secret";
    process.env.NODE_ENV = "test";
    process.env.AUTH_METHOD = "password";
    const { createApp } = await import("../../app.ts");
    const { pool, closeDb } = await import("../../db/client.ts");
    const { withTenant } = await import("../../db/tenant.ts");
    const { signAccessToken } = await import("../auth/tokens.ts");
    const { devices } = await import("../../db/schema/businesses.ts");
    const { items } = await import("../../db/schema/items.ts");
    const { ledgerEntries, stockMovements } = await import("../../db/schema/ledger.ts");
    const { postedTransactions, paymentAllocations } =
      await import("../../db/schema/transactions.ts");
    const server = createApp().listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await closeDb();
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;
    function client(accessToken: string | null = null) {
      const tokens: TokenStorage = {
        getAccessToken: async () => accessToken,
        getRefreshToken: async () => null,
        saveTokens: async () => {},
        clearTokens: async () => {},
      };
      return createApiClient({ baseUrl, tokens });
    }
    const account = await createLegacyTestAccount(
      baseUrl,
      `+91${randomInt(6_000_000_000, 9_999_999_999)}`,
      "transaction test password",
    );
    const a = uuidv7(),
      b = uuidv7(),
      deviceId = uuidv7(),
      itemId = uuidv7();
    const root = client(account.accessToken);
    await root.account.createBusiness({ id: a, name: "Transaction test", stateCode: 29 });
    await root.account.createBusiness({ id: b, name: "Other transaction test", stateCode: 29 });
    await withTenant(a, async (tx) => {
      await tx.insert(devices).values({ id: deviceId, businessId: a, counterCode: "C1" });
      await tx
        .insert(items)
        .values({ id: itemId, businessId: a, name: "Original item", hsn: "1234", unit: "PCS" });
    });
    const token = await signAccessToken({
      sub: account.userId,
      biz: a,
      role: "owner",
      did: deviceId,
    });
    const owner = client(token);
    const outsider = client(
      await signAccessToken({ sub: account.userId, biz: b, role: "owner", did: null }),
    );
    let serial = 0;
    const number = () => `INV/C1/2627/${String(++serial).padStart(4, "0")}`;
    const contact = async (opening = 0) =>
      (
        await owner.parties.create({
          id: uuidv7(),
          mutationId: uuidv7(),
          name: "Mixed customer and supplier",
          type: "customer",
          stateCode: 29,
          ...(opening
            ? { openingEntry: { id: uuidv7(), amountPaise: opening, asOfDate: "2026-04-01" } }
            : {}),
        })
      ).party;
    const invoiceInput = (
      partyId: string,
      override: Partial<CreateTransactionInput> = {},
    ): CreateTransactionInput => ({
      id: uuidv7(),
      mutationId: uuidv7(),
      partyId,
      number: number(),
      kind: "sale",
      date: "2026-05-01",
      supplyType: "intra",
      dueDate: "2026-05-31",
      lines: [{ id: uuidv7(), itemId, qtyMilli: 1000, ratePaise: 10000, gstRateBp: 1800 }],
      ...override,
    });
    const paymentInput = (
      partyId: string,
      amountPaise: number,
      override: Partial<CreateTransactionPaymentInput> = {},
    ): CreateTransactionPaymentInput => ({
      id: uuidv7(),
      mutationId: uuidv7(),
      partyId,
      kind: "payment-in",
      number: uuidv7(),
      date: "2026-05-02",
      payments: [{ amountPaise, mode: "cash" }],
      ...override,
    });
    const cancel = (id: string) =>
      owner.transactions.cancel(id, {
        id: uuidv7(),
        mutationId: uuidv7(),
        date: "2026-05-10",
        reason: "Synthetic reversal",
      });
    const status = (expected: number) => (error: unknown) =>
      error instanceof ApiError && error.status === expected;
    const snapshotCounts = async () =>
      withTenant(a, async (tx) => {
        const { rows } = await tx.execute(
          sql`select (select count(*)::int from posted_transactions) documents, (select count(*)::int from invoices) invoices, (select count(*)::int from ledger_entries) ledger, (select count(*)::int from stock_movements) stock, (select count(*)::int from sync_log) sync`,
        );
        return rows[0];
      });

    await t.test(
      "catalogue search pages before loading stock and keeps tenant totals independent of filters",
      async () => {
        const searchBusiness = uuidv7();
        await root.account.createBusiness({
          id: searchBusiness,
          name: "Catalogue search test",
          stateCode: 29,
        });
        const searchToken = await signAccessToken({
          sub: account.userId,
          biz: searchBusiness,
          role: "owner",
          did: null,
        });
        const catalogue = client(searchToken);
        const category = (
          await catalogue.items.createCategory({ mutationId: uuidv7(), name: "Catalogue fixtures" })
        ).category;
        const stockItem = (
          await catalogue.items.create({
            id: uuidv7(),
            name: "Catalogue special %_! gear",
            sku: "CAT-0123",
            hsn: "3401",
            categoryId: category.id,
            lowStockAtMilli: 2000,
            customFields: [{ id: uuidv7(), name: "Colour", value: "Ocean blue" }],
          })
        ).item;
        const qtyItem = (
          await catalogue.items.create({ id: uuidv7(), name: "Catalogue high stock" })
        ).item;
        const batchItem = (
          await catalogue.items.create({
            id: uuidv7(),
            name: "Tracked product fixture",
            tracking: {
              mode: "batch",
              batches: [{ id: uuidv7(), number: "LOT-SEARCH-42" }],
            },
          })
        ).item;
        const serialItem = (
          await catalogue.items.create({
            id: uuidv7(),
            name: "Serialized product fixture",
            tracking: {
              mode: "serial",
              serials: [{ id: uuidv7(), number: "SN-SEARCH-89", openingGodownId: "main" }],
            },
          })
        ).item;
        for (const [id, qtyMilli] of [
          [stockItem.id, 2000],
          [qtyItem.id, 10000],
        ] as const) {
          await catalogue.inventory.openingStock({
            itemId: id,
            mutationId: uuidv7(),
            godownId: "main",
            date: "2026-05-01",
            qtyMilli,
          });
        }
        await withTenant(searchBusiness, async (tx) => {
          await tx.insert(items).values(
            Array.from({ length: 300 }, (_, index) => ({
              id: uuidv7(),
              businessId: searchBusiness,
              type: "service" as const,
              name: "Catalogue paging " + String(index).padStart(3, "0"),
            })),
          );
          await tx
            .insert(items)
            .values({
              id: uuidv7(),
              businessId: searchBusiness,
              name: "Catalogue paging archived",
              deletedAt: new Date(),
            });
        });
        const first = await catalogue.inventory.searchItems({
          search: "catalogue paging",
          type: "service",
          perPage: 100,
          includeSummary: "true",
        });
        const second = await catalogue.inventory.searchItems({
          search: "catalogue paging",
          type: "service",
          perPage: 100,
          page: 2,
        });
        const third = await catalogue.inventory.searchItems({
          search: "catalogue paging",
          type: "service",
          perPage: 100,
          page: 3,
        });
        assert.equal(first.totalCount, 300);
        assert.equal(
          new Set([...first.items, ...second.items, ...third.items].map((row) => row.id)).size,
          300,
        );
        assert.equal(second.items[0]?.name, "Catalogue paging 100");
        const empty = await catalogue.inventory.searchItems({
          search: "catalogue paging",
          perPage: 100,
          page: 4,
        });
        assert.deepEqual(empty.items, []);
        assert.equal(empty.totalCount, 300);
        assert.equal(first.summary?.lowStockCount, 1);
        assert.deepEqual(first.summary?.categoryCounts, [
          { categoryId: category.id, itemCount: 1 },
        ]);
        assert.equal(second.summary, undefined);
        for (const search of ["%_!", "ocean BLUE", "3401", "cat-0123", "Catalogue fixtures"]) {
          assert.equal(
            (await catalogue.inventory.searchItems({ search, categoryId: category.id })).items[0]
              ?.id,
            stockItem.id,
          );
        }
        assert.equal(
          (await catalogue.inventory.searchItems({ search: "lot-search-42" })).items[0]?.id,
          batchItem.id,
        );
        assert.equal(
          (await catalogue.inventory.searchItems({ search: "sn-search-89" })).items[0]?.id,
          serialItem.id,
        );
        assert.deepEqual((await catalogue.inventory.searchItems({ sku: "CAT-012" })).items, []);
        assert.equal(
          (await catalogue.inventory.searchItems({ sku: "cat-0123" })).items[0]?.stockQtyMilli,
          2000,
        );
        assert.deepEqual(
          (
            await catalogue.inventory.searchItems({
              search: "catalogue",
              sortBy: "stock",
              sortOrder: "desc",
              perPage: 2,
            })
          ).items.map((row) => row.id),
          [qtyItem.id, stockItem.id],
        );
        assert.equal(
          (await catalogue.inventory.searchItems({ lowStock: "true" })).items[0]?.id,
          stockItem.id,
        );
        assert.equal(
          (await catalogue.inventory.searchItems({ lowStock: "false", itemId: stockItem.id }))
            .totalCount,
          0,
        );
        assert.equal(
          (await outsider.inventory.searchItems({ itemId: stockItem.id, includeSummary: "true" }))
            .totalCount,
          0,
        );
        await assert.rejects(client().inventory.searchItems(), status(401));
        assert.equal(
          (
            await fetch(baseUrl + "/inventory/items/search?page=1&page=2", {
              headers: { authorization: "Bearer " + searchToken },
            })
          ).status,
          400,
        );
      },
    );

    await t.test(
      "Swagger and authentication expose the complete implemented contract",
      async () => {
        const spec = (await fetch(baseUrl + "/openapi.json").then((r) => r.json())) as {
          paths: Record<string, Record<string, unknown>>;
        };
        for (const path of [
          "/transactions",
          "/transactions/{id}",
          "/transactions/returns",
          "/transactions/payments",
          "/transactions/{id}/cancel",
          "/transactions/{id}/allocations",
          "/parties/{id}/balance",
          "/parties/{id}/opening-entry",
          "/parties/{id}/ledger",
        ])
          assert.ok(spec.paths[path], path);
        await assert.rejects(client().transactions.list(), status(401));
        await assert.rejects(root.transactions.list(), status(403));
      },
    );
    await t.test(
      "invoice discovery filters before pagination and reconciles global totals with detail",
      async () => {
        let p = await contact();
        const name = `REA Invoice Search 100%_ ${uuidv7()}`;
        p = (
          await owner.parties.patch(p.id, {
            mutationId: uuidv7(),
            baseVersion: p.version,
            changes: { name },
          })
        ).party;
        const make = async (ratePaise: number, extra: Partial<CreateTransactionInput> = {}) =>
          owner.transactions.create(
            invoiceInput(p.id, {
              lines: [{ id: uuidv7(), itemId, qtyMilli: 1000, ratePaise, gstRateBp: 0 }],
              dueDate: "2026-05-03",
              ...extra,
            }),
          );
        const unpaid = await make(10000);
        const partial = await make(20000, {
          date: "2026-05-02",
          payments: [{ amountPaise: 5000, mode: "cash" }],
        });
        const paid = await make(30000, {
          date: "2026-05-03",
          payments: [{ amountPaise: 30000, mode: "cash" }],
        });
        const cancelled = await make(40000, { date: "2026-05-03" });
        await cancel(cancelled.transaction.id);
        const undated = await make(50000, { date: "2026-05-04", dueDate: null });
        const filter = {
          partyId: p.id,
          kind: "sale" as const,
          search: "100%_",
          startDate: "2026-05-01",
          endDate: "2026-05-04",
        };
        const before = await snapshotCounts();
        const first = await owner.transactions.list({
          ...filter,
          perPage: 2,
          sortBy: "totalPaise",
          sortDirection: "asc",
        });
        assert.equal(first.totalCount, 5);
        assert.deepEqual(
          first.transactions.map((row) => row.transaction.id),
          [unpaid.transaction.id, partial.transaction.id],
        );
        assert.deepEqual(first.summary, {
          activeCount: 4,
          cancelledCount: 1,
          totalPaise: 110000,
          settledPaise: 35000,
          remainingPaise: 75000,
          overduePaise: 25000,
          cancelledTotalPaise: 40000,
        });
        const next = await owner.transactions.list({
          ...filter,
          perPage: 2,
          page: 2,
          sortBy: "totalPaise",
          sortDirection: "asc",
        });
        assert.deepEqual(next.summary, first.summary);
        assert.deepEqual(
          next.transactions.map((row) => row.transaction.id),
          [paid.transaction.id, cancelled.transaction.id],
        );
        const beyond = await owner.transactions.list({ ...filter, page: 99 });
        assert.equal(beyond.transactions.length, 0);
        assert.equal(beyond.totalCount, 5);
        assert.deepEqual(beyond.summary, first.summary);
        for (const state of ["unpaid", "partial", "paid", "cancelled"] as const) {
          const result = await owner.transactions.list({ ...filter, status: state });
          assert.equal(result.totalCount, state === "unpaid" ? 2 : 1);
          for (const row of result.transactions)
            assert.deepEqual(row, await owner.transactions.get(row.transaction.id));
        }
        const overdue = await owner.transactions.list({
          ...filter,
          overdue: "true",
          sortBy: "remainingPaise",
          sortDirection: "desc",
        });
        assert.deepEqual(
          overdue.transactions.map((row) => row.transaction.id),
          [partial.transaction.id, unpaid.transaction.id],
        );
        assert.equal(overdue.summary.remainingPaise, 25000);
        assert.equal(
          (await owner.transactions.list({ ...filter, overdue: "false" })).totalCount,
          3,
        );
        for (const sortDirection of ["asc", "desc"] as const) {
          const byDue = await owner.transactions.list({
            ...filter,
            sortBy: "dueDate",
            sortDirection,
          });
          assert.equal(byDue.transactions.at(-1)!.transaction.id, undated.transaction.id);
          for (const sortBy of ["number", "partyName", "date"] as const) {
            const a = await owner.transactions.list({
              ...filter,
              sortBy,
              sortDirection,
              perPage: 2,
            });
            const b = await owner.transactions.list({
              ...filter,
              sortBy,
              sortDirection,
              perPage: 2,
              page: 2,
            });
            assert.equal(
              new Set([...a.transactions, ...b.transactions].map((row) => row.transaction.id)).size,
              4,
            );
          }
        }
        assert.equal(
          (
            await owner.transactions.list({
              ...filter,
              search: unpaid.transaction.number.toLowerCase(),
            })
          ).totalCount,
          1,
        );
        assert.equal(
          (await owner.transactions.list({ ...filter, search: "REA INVOICE SEARCH" })).totalCount,
          5,
        );
        assert.equal(
          (await owner.transactions.list({ ...filter, search: "100\\%_" })).totalCount,
          0,
        );
        const empty = await owner.transactions.list({ ...filter, search: "no matching document" });
        assert.equal(empty.totalCount, 0);
        assert.deepEqual(Object.values(empty.summary), [0, 0, 0, 0, 0, 0, 0]);
        assert.deepEqual(await snapshotCounts(), before);
        const other = await outsider.transactions.list({
          search: "REA INVOICE SEARCH",
          kind: "sale",
        });
        assert.equal(other.totalCount, 0);
        assert.equal(other.summary.totalPaise, 0);
        await assert.rejects(outsider.transactions.list(filter), status(404));
        for (const query of [
          "sortBy=malicious",
          "overdue=yes",
          "status=unknown",
          "search=",
          "perPage=101",
          "sortDirection=ASC",
          "startDate=2026-05-04&endDate=2026-05-01",
        ]) {
          const invalid = await fetch(baseUrl + "/transactions?" + query, {
            headers: { authorization: `Bearer ${token}` },
          });
          assert.equal(invalid.status, 400);
        }
        const spec = (await fetch(baseUrl + "/openapi.json").then((r) => r.json())) as {
          paths: Record<string, { get: { parameters: { name: string }[] } }>;
        };
        for (const key of ["search", "status", "overdue", "sortBy", "sortDirection"])
          assert.ok(spec.paths["/transactions"]!.get.parameters.some((p) => p.name === key));
        // A later allocation and return still affect invoices selected by an earlier date range.
        const payment = await owner.transactions.createPayment({
          ...paymentInput(p.id, 10000),
          date: "2026-05-06",
          allocations: [{ transactionId: partial.transaction.id, amountPaise: 10000 }],
        });
        const returned = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: unpaid.transaction.id,
          number: number(),
          date: "2026-05-07",
          lines: [{ id: uuidv7(), sourceLineId: unpaid.transaction.lines[0]!.id, qtyMilli: 500 }],
        });
        let changed = await owner.transactions.list(filter);
        assert.equal(changed.summary.settledPaise, 50000);
        assert.equal(changed.summary.remainingPaise, 60000);
        for (const row of changed.transactions)
          assert.deepEqual(row, await owner.transactions.get(row.transaction.id));
        await cancel(payment.transaction.id);
        await cancel(returned.transaction.id);
        changed = await owner.transactions.list(filter);
        assert.deepEqual(changed.summary, first.summary);
        const payments = await owner.transactions.list({
          partyId: p.id,
          kind: "payment-in",
          status: "cancelled",
        });
        assert.equal(payments.totalCount, 1);
        assert.equal(payments.summary.totalPaise, 0);
        assert.equal(
          (await owner.transactions.list({ partyId: p.id, kind: "sales-return", status: "posted" }))
            .totalCount,
          0,
        );
        p = (
          await owner.parties.patch(p.id, {
            mutationId: uuidv7(),
            baseVersion: p.version,
            changes: { name: "Renamed after posting" },
          })
        ).party;
        assert.equal((await owner.transactions.list(filter)).totalCount, 5);
        await assert.rejects(
          outsider.transactions.list({ partyId: p.id, search: name }),
          status(404),
        );
        assert.equal((await outsider.transactions.list({ search: name })).totalCount, 0);
      },
    );
    await t.test(
      "mixed-tax invoice pricing reaches payments, credit limits, reports, replay and original-value returns",
      async () => {
        const p = await contact();
        await owner.parties.patch(p.id, {
          mutationId: uuidv7(),
          baseVersion: p.version,
          changes: { creditLimitPaise: 21000 },
        });
        const request = invoiceInput(p.id, {
          lines: [500, 1800].map((gstRateBp) => ({
            id: uuidv7(),
            itemId,
            qtyMilli: 1000,
            ratePaise: 10000,
            gstRateBp,
          })),
          invoiceDiscount: { timing: "after-tax", type: "percentage", rateBp: 1000 },
          additionalCharges: [
            { id: uuidv7(), name: "Delivery", amountPaise: 2000, gstRateBp: 1800 },
          ],
          roundOff: true,
        });
        const before = await snapshotCounts();
        await assert.rejects(
          owner.transactions.create(request),
          (error) => error instanceof ApiError && error.code === "credit_limit_exceeded",
        );
        assert.deepEqual(await snapshotCounts(), before);
        request.payments = [
          { mode: "cash", amountPaise: 3000 },
          { mode: "cash", amountPaise: 2000 },
        ];
        const posted = await owner.transactions.create(request);
        const { transaction: source } = posted;
        assert.equal(source.totals.taxablePaise, 22000);
        assert.equal(source.totals.cgstPaise, 1330);
        assert.equal(source.totals.sgstPaise, 1330);
        assert.equal(source.pricing!.invoiceDiscountPaise, 2466);
        assert.equal(source.totals.roundOffPaise, 6);
        assert.equal(source.totals.totalPaise, 22200);
        assert.equal(posted.remainingPaise, 17200);
        assert.equal(source.balanceEffectPaise, 17200);
        const saved = await snapshotCounts();
        assert.deepEqual(await owner.transactions.create(request), posted);
        assert.deepEqual(await snapshotCounts(), saved);
        await assert.rejects(outsider.transactions.get(source.id), status(404));
        const report = await owner.reports.outstanding({ partyId: p.id, asOfDate: "2026-05-01" });
        assert.equal(report.summary.totalOutstandingPaise, 17200);
        assert.equal(
          (await owner.parties.ledger(p.id, { startDate: "2026-05-01", endDate: "2026-05-10" }))
            .closingBalancePaise,
          17200,
        );
        const { invoices } = await import("../../db/schema/invoices.ts");
        await withTenant(a, async (tx) => {
          const [row] = await tx.select().from(invoices).where(eq(invoices.id, source.id));
          assert.equal(row!.totalPaise, 22200);
          assert.equal(row!.taxablePaise, 22000);
        });
        const returned = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: source.id,
          number: number(),
          date: "2026-05-02",
          lines: [{ id: uuidv7(), sourceLineId: source.lines[0]!.id, qtyMilli: 500 }],
        });
        const rest = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: source.id,
          number: number(),
          date: "2026-05-03",
          lines: [
            { id: uuidv7(), sourceLineId: source.lines[0]!.id, qtyMilli: 500 },
            { id: uuidv7(), sourceLineId: source.lines[1]!.id, qtyMilli: 1000 },
          ],
        });
        for (const key of [
          "taxablePaise",
          "cgstPaise",
          "sgstPaise",
          "subTotalPaise",
          "roundOffPaise",
          "totalPaise",
        ] as const)
          assert.equal(
            returned.transaction.totals[key] + rest.transaction.totals[key],
            source.totals[key],
          );
        assert.equal(
          returned.transaction.pricing!.invoiceDiscountPaise +
            rest.transaction.pricing!.invoiceDiscountPaise,
          2466,
        );
        assert.equal((await owner.parties.balance(p.id)).balancePaise, -5000);
        assert.equal((await owner.transactions.get(source.id)).remainingPaise, 0);
        assert.equal(
          (await owner.reports.outstanding({ partyId: p.id, asOfDate: "2026-05-03" })).summary
            .totalOutstandingPaise,
          0,
        );
        await assert.rejects(cancel(source.id), status(409));
        await cancel(returned.transaction.id);
        const repeated = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: source.id,
          number: number(),
          date: "2026-05-10",
          lines: [{ id: uuidv7(), sourceLineId: source.lines[0]!.id, qtyMilli: 500 }],
        });
        assert.deepEqual(repeated.transaction.totals, returned.transaction.totals);
        assert.deepEqual((await owner.transactions.get(source.id)).transaction, source);
        await cancel(rest.transaction.id);
        await cancel(repeated.transaction.id);
        await cancel(source.id);
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 0);
      },
    );
    await t.test(
      "purchase before-tax pricing and manual rounding reconcile through supplier returns",
      async () => {
        const p = await contact();
        const request = invoiceInput(p.id, {
          kind: "purchase",
          lines: [500, 1800].map((gstRateBp) => ({
            id: uuidv7(),
            itemId,
            qtyMilli: 1000,
            ratePaise: 10000,
            gstRateBp,
          })),
          invoiceDiscount: { timing: "before-tax", type: "amount", amountPaise: 3000 },
          additionalCharges: [
            { id: uuidv7(), name: "Freight", amountPaise: 2000, gstRateBp: 1800 },
          ],
          manualRoundOffPaise: -15,
        });
        const source = (await owner.transactions.create(request)).transaction;
        assert.equal(source.totals.totalPaise, 21300);
        assert.equal(source.balanceEffectPaise, -21300);
        assert.equal(source.totals.taxablePaise, 19000);
        assert.equal(source.pricing!.invoiceDiscountPaise, 3000);
        const supplier = await owner.reports.outstanding({
          partyId: p.id,
          direction: "payable",
          asOfDate: "2026-05-01",
        });
        assert.equal(supplier.summary.totalOutstandingPaise, 21300);
        const returned = (
          await owner.transactions.createReturn({
            id: uuidv7(),
            mutationId: uuidv7(),
            sourceId: source.id,
            number: number(),
            date: "2026-05-02",
            lines: source.lines.map((line) => ({
              id: uuidv7(),
              sourceLineId: line.id,
              qtyMilli: line.qtyMilli,
            })),
          })
        ).transaction;
        assert.deepEqual(returned.totals, source.totals);
        assert.deepEqual(returned.pricing, source.pricing);
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 0);
        await cancel(returned.id);
        await cancel(source.id);
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 0);
      },
    );
    await t.test(
      "invalid pricing is rejected atomically and Swagger exposes pricing inputs and snapshots",
      async () => {
        const p = await contact();
        const before = await snapshotCounts();
        const request = invoiceInput(p.id);
        for (const extra of [
          { invoiceDiscount: { timing: "after-tax", type: "amount", amountPaise: 11801 } },
          { invoiceDiscount: { timing: "before-tax", type: "amount", amountPaise: 10001 } },
          { manualRoundOffPaise: 1, roundOff: true },
          { manualRoundOffPaise: -100 },
          { lines: [{ ...request.lines[0], discountPaise: 10001 }] },
          {
            lines: [{ ...request.lines[0], discountPaise: 10 }],
            invoiceDiscount: { timing: "before-tax", type: "amount", amountPaise: 100 },
          },
          { additionalCharges: [{ id: uuidv7(), name: "Invalid", amountPaise: 1, gstRateBp: -1 }] },
        ]) {
          const result = await fetch(baseUrl + "/transactions", {
            method: "POST",
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify({ ...request, ...extra }),
          });
          assert.equal(result.status, 400, JSON.stringify(extra));
        }
        assert.deepEqual(await snapshotCounts(), before);
        const spec = await fetch(baseUrl + "/openapi.json").then((r) => r.text());
        for (const field of [
          "invoiceDiscount",
          "additionalCharges",
          "manualRoundOffPaise",
          "beforeTaxDiscountPaise",
          "afterTaxDiscountPaise",
          "roundOffMode",
        ])
          assert.ok(spec.includes(`"${field}"`), field);
      },
    );
    await t.test(
      "invoice previews resolve defaults without writes and post matching totals and shipping snapshots",
      async () => {
        const shippingId = uuidv7();
        const p = (
          await owner.parties.create({
            id: uuidv7(),
            mutationId: uuidv7(),
            name: "Draft customer",
            stateCode: 29,
            creditPeriodDays: 30,
            shipping: {
              defaultAddressId: shippingId,
              addresses: [
                {
                  id: shippingId,
                  name: "Depot",
                  address: "Synthetic street",
                  stateCode: 29,
                  city: null,
                  pincode: null,
                },
              ],
            },
          })
        ).party;
        const product = (
          await owner.items.create({
            id: uuidv7(),
            name: "Preview product",
            salePricePaise: 10000,
            gstRateBp: 1800,
            salesDiscount: { kind: "percent", basisPoints: 1000 },
            alternativeUnit: { unit: "BOX", primaryQtyMilli: 2000 },
          })
        ).item;
        await owner.inventory.openingStock({
          mutationId: uuidv7(),
          itemId: product.id,
          godownId: "main",
          date: "2026-05-01",
          qtyMilli: 10000,
        });
        const request = {
          id: uuidv7(),
          kind: "sale" as const,
          partyId: p.id,
          date: "2026-05-01",
          lines: [{ id: uuidv7(), itemId: product.id, qtyMilli: 1000, sellingUnit: "BOX" }],
        };
        const unknownState = (
          await owner.parties.create({
            id: uuidv7(),
            mutationId: uuidv7(),
            name: "State needs confirmation",
          })
        ).party;
        const before = await snapshotCounts();
        const preview = await owner.transactions.preview(request);
        assert.deepEqual(await snapshotCounts(), before);
        assert.equal(preview.canPost, true);
        assert.equal(preview.input.lines[0]!.ratePaise, 20000);
        assert.equal(preview.input.lines[0]!.discountPaise, 2000);
        assert.equal(preview.invoice.totals.totalPaise, 21240);
        assert.equal(preview.party.suggestedDueDate, "2026-05-31");
        assert.equal(preview.input.dueDate, null);
        assert.equal(preview.invoice.shippingAddressSnapshot!.id, shippingId);
        assert.equal(preview.settings.version, 0);
        const withoutDevice = client(
          await signAccessToken({ sub: account.userId, biz: a, role: "owner", did: null }),
        );
        const needsDevice = await withoutDevice.transactions.preview(request);
        assert.equal(needsDevice.canPost, false);
        assert.ok(needsDevice.issues.some((issue) => issue.code === "device_required"));
        const unconfirmed = await owner.transactions.preview({
          ...request,
          partyId: unknownState.id,
        });
        assert.equal(unconfirmed.canPost, false);
        assert.ok(unconfirmed.issues.some((issue) => issue.code === "supply_type_required"));
        const overridden = await owner.transactions.preview({
          ...request,
          lines: [{ ...request.lines[0]!, ratePaise: 0, discountPaise: 0 }],
        });
        assert.equal(overridden.invoice.totals.totalPaise, 0);
        const beforeTax = await owner.transactions.preview({
          ...request,
          invoiceDiscount: { timing: "before-tax", type: "percentage", rateBp: 500 },
        });
        assert.equal(beforeTax.input.lines[0]!.discountPaise, 0);
        const overdraw = await owner.transactions.preview({
          ...request,
          lines: [0, 1].map(() => ({ ...request.lines[0]!, id: uuidv7(), qtyMilli: 3000 })),
        });
        assert.equal(overdraw.canPost, false);
        assert.ok(overdraw.issues.some((issue) => issue.code === "insufficient_stock"));
        await assert.rejects(outsider.transactions.preview(request), status(404));
        await assert.rejects(
          owner.transactions.preview({ ...request, shippingAddressId: uuidv7() }),
          status(400),
        );
        assert.deepEqual(await snapshotCounts(), before);
        const posted = await owner.transactions.create({
          ...preview.input,
          mutationId: uuidv7(),
          number: number(),
        });
        assert.deepEqual(posted.transaction.totals, preview.invoice.totals);
        assert.deepEqual(posted.transaction.lines, preview.invoice.lines);
        assert.deepEqual(
          posted.transaction.shippingAddressSnapshot,
          preview.invoice.shippingAddressSnapshot,
        );
        assert.equal((await owner.inventory.balances({ itemId: product.id })).totalQtyMilli, 8000);
        await cancel(posted.transaction.id);
        const spec = (await fetch(baseUrl + "/openapi.json").then((r) => r.json())) as {
          paths: Record<string, { post?: { responses: Record<string, unknown> } }>;
        };
        assert.ok(spec.paths["/transactions/preview"]!.post!.responses["200"]);
      },
    );
    await t.test(
      "purchase preview rejects duplicate serials across different godowns without posting",
      async () => {
        const p = await contact();
        const serialId = uuidv7();
        const item = (
          await owner.items.create({
            id: uuidv7(),
            name: "Draft serial receipt",
            tracking: {
              mode: "serial",
              serials: [{ id: serialId, number: "PREVIEW-SN", openingGodownId: "main" }],
            },
          })
        ).item;
        const warehouse = (
          await owner.inventory.createGodown({
            mutationId: uuidv7(),
            name: "Preview serial destination",
          })
        ).godown;
        const before = await snapshotCounts();
        const preview = await owner.transactions.preview({
          id: uuidv7(),
          kind: "purchase",
          partyId: p.id,
          date: "2026-05-01",
          lines: ["main", warehouse.id].map((godownId) => ({
            id: uuidv7(),
            itemId: item.id,
            qtyMilli: 1000,
            serialSelections: [{ serialId, godownId }],
          })),
        });
        assert.equal(preview.canPost, false);
        assert.ok(preview.issues.some((issue) => issue.code === "duplicate_serial"));
        assert.deepEqual(await snapshotCounts(), before);
      },
    );
    await t.test(
      "warehouse transfers preserve total stock, isolate tenants and replay once",
      async () => {
        const legacyItem = (
          await owner.items.create({ id: uuidv7(), name: "Legacy inventory item" })
        ).item;
        const secondItem = (await owner.items.create({ id: uuidv7(), name: "Bulk transfer item" }))
          .item;
        const date = "2026-05-01";
        await withTenant(a, (tx) =>
          tx.insert(stockMovements).values({
            id: uuidv7(),
            businessId: a,
            itemId: legacyItem.id,
            qtyMilli: 2000,
            reason: "purchase",
          }),
        );
        assert.deepEqual((await owner.inventory.balances({ itemId: legacyItem.id })).balances, [
          { godownId: "main", qtyMilli: 2000 },
        ]);

        const creation = { mutationId: uuidv7(), name: "Test warehouse" };
        const { godown } = await owner.inventory.createGodown(creation);
        assert.deepEqual(await owner.inventory.createGodown(creation), { godown });
        assert.deepEqual(
          (await outsider.inventory.listGodowns()).godowns.map((row) => row.id),
          ["main"],
        );
        await assert.rejects(
          outsider.inventory.patchGodown(godown.id, {
            mutationId: uuidv7(),
            baseVersion: 1,
            archived: true,
          }),
          status(404),
        );
        await assert.rejects(
          owner.inventory.createGodown({ mutationId: uuidv7(), name: "test WAREHOUSE" }),
          status(409),
        );

        const opening = {
          mutationId: uuidv7(),
          itemId: secondItem.id,
          godownId: "main",
          date,
          qtyMilli: 4000,
        };
        const opened = await owner.inventory.openingStock(opening);
        assert.deepEqual(await owner.inventory.openingStock(opening), opened);
        await assert.rejects(
          owner.inventory.openingStock({ ...opening, mutationId: uuidv7() }),
          status(409),
        );
        const transfer = {
          mutationId: uuidv7(),
          date,
          fromGodownId: "main",
          toGodownId: godown.id,
          lines: [
            { itemId: legacyItem.id, qtyMilli: 2500 },
            { itemId: secondItem.id, qtyMilli: 1000 },
          ],
        };
        const results = await Promise.all([
          owner.inventory.transfer(transfer),
          owner.inventory.transfer(transfer),
        ]);
        assert.deepEqual(results[0], results[1]);
        assert.equal(results[0]!.movements.length, 4);
        assert.deepEqual(await owner.inventory.balances({ itemId: legacyItem.id }), {
          itemId: legacyItem.id,
          totalQtyMilli: 2000,
          balances: [
            { godownId: "main", qtyMilli: -500 },
            { godownId: godown.id, qtyMilli: 2500 },
          ],
        });
        await assert.rejects(
          owner.inventory.transfer({ ...transfer, lines: [transfer.lines[0]!] }),
          status(409),
        );
        await assert.rejects(
          owner.inventory.transfer({
            ...transfer,
            mutationId: uuidv7(),
            lines: [...transfer.lines, { itemId: uuidv7(), qtyMilli: 1000 }],
          }),
          status(404),
        );
        assert.equal(
          (await owner.inventory.balances({ itemId: secondItem.id, godownId: godown.id }))
            .totalQtyMilli,
          1000,
        );
        await assert.rejects(
          owner.inventory.patchGodown(godown.id, {
            mutationId: uuidv7(),
            baseVersion: 1,
            archived: true,
          }),
          status(409),
        );
        await assert.rejects(
          owner.items.update(legacyItem.id, { baseVersion: legacyItem.version, unit: "KG" }),
          status(409),
        );
        await assert.rejects(
          owner.items.remove(legacyItem.id, { baseVersion: legacyItem.version }),
          status(409),
        );

        for (const line of transfer.lines)
          await owner.inventory.adjustStock({
            mutationId: uuidv7(),
            date,
            itemId: line.itemId,
            godownId: godown.id,
            qtyMilli: -line.qtyMilli,
          });
        const archived = await owner.inventory.patchGodown(godown.id, {
          mutationId: uuidv7(),
          baseVersion: 1,
          archived: true,
        });
        assert.equal(archived.godown.archived, true);
        await assert.rejects(
          owner.inventory.transfer({ ...transfer, mutationId: uuidv7() }),
          status(409),
        );
        const history = await owner.inventory.history({
          itemId: legacyItem.id,
          godownId: godown.id,
          limit: 1,
        });
        assert.equal(history.movements[0]?.reason, "adjustment");
        assert.equal(history.nextOffset, 1);
        const next = await owner.inventory.history({
          itemId: legacyItem.id,
          godownId: godown.id,
          limit: 1,
          offset: 1,
        });
        assert.equal(next.movements[0]?.reason, "transfer");
        assert.equal(next.nextOffset, null);

        const feed = await owner.sync.pull(0);
        const transferEvents = feed.changes.filter(
          (change) =>
            change.entity === "stock-movement" &&
            results[0]!.movements.some((move) => move.id === change.entityId),
        );
        assert.equal(transferEvents.length, 4);
        const spec = (await fetch(baseUrl + "/openapi.json").then((r) => r.json())) as {
          paths: Record<string, Record<string, unknown>>;
        };
        for (const [path, method] of [
          ["godowns", "get"],
          ["godowns", "post"],
          ["godowns/{id}", "patch"],
          ["balances", "get"],
          ["movements", "get"],
          ["opening-stock", "post"],
          ["adjustments", "post"],
          ["transfers", "post"],
        ])
          assert.ok(spec.paths["/inventory/" + path]?.[method!], path);
      },
    );
    await t.test("item pricing and alternative units round-trip independently", async () => {
      const alternativeUnit = { unit: "BOX", primaryQtyMilli: 12_000 };
      const salesDiscount = { kind: "percent", basisPoints: 1_500 } as const;
      const { item } = await owner.items.create({
        id: uuidv7(),
        name: "Boxed product",
        alternativeUnit,
        salesDiscount,
      });
      assert.deepEqual(item.alternativeUnit, alternativeUnit);
      assert.deepEqual(item.salesDiscount, salesDiscount);
      const listed = (await owner.items.list()).items.find(({ id }) => id === item.id);
      assert.deepEqual(listed?.salesDiscount, salesDiscount);
      assert.deepEqual(listed?.alternativeUnit, alternativeUnit);

      await assert.rejects(
        owner.items.update(item.id, { baseVersion: item.version, unit: "box" }),
        status(400),
      );
      assert.throws(
        () =>
          owner.items.update(item.id, {
            baseVersion: item.version,
            salesDiscount: { kind: "percent", basisPoints: 10_001 },
          }),
        { name: "ZodError" },
      );
      const updated = await owner.items.update(item.id, {
        baseVersion: item.version,
        salesDiscount: { kind: "fixed", amountPaise: 500 },
      });
      assert.deepEqual(updated.item.alternativeUnit, alternativeUnit);
      assert.deepEqual(updated.item.salesDiscount, { kind: "fixed", amountPaise: 500 });
      const cleared = await owner.items.update(item.id, {
        baseVersion: updated.item.version,
        alternativeUnit: null,
        salesDiscount: null,
      });
      assert.equal(cleared.item.alternativeUnit, null);
      assert.equal(cleared.item.salesDiscount, null);
    });

    await t.test("tracked item setup is persisted without creating stock", async () => {
      const { godown } = await owner.inventory.createGodown({
        name: "Tracked opening location",
        mutationId: uuidv7(),
      });
      const batch = {
        id: uuidv7(),
        number: "LOT-01",
        manufacturedOn: "2026-04-01",
        expiresOn: "2026-10-01",
        openingAllocations: [{ godownId: godown.id, qtyMilli: 2500 }],
      };
      const image = { kind: "placeholder" } as const;
      const customFields = [{ id: uuidv7(), name: "Colour", value: "Blue" }];
      const tracking = { mode: "batch", batches: [batch] } as const;
      await assert.rejects(
        outsider.items.create({
          id: uuidv7(),
          name: "Foreign location",
          tracking: { ...tracking, batches: [batch] },
        }),
        status(404),
      );
      const { item } = await owner.items.create({
        id: uuidv7(),
        name: "Tracked item",
        tracking: { ...tracking, batches: [batch] },
        image,
        customFields,
      });
      assert.equal(item.tracking.mode, "batch");
      if (item.tracking.mode !== "batch") throw new Error("Expected a batch item");
      assert.deepEqual(item.tracking.batches[0]?.openingAllocations, batch.openingAllocations);
      assert.ok(item.tracking.batches[0]?.createdAt);
      assert.deepEqual(item.image, image);
      assert.deepEqual(item.customFields, customFields);
      assert.deepEqual((await owner.inventory.history({ itemId: item.id })).movements, []);
      await assert.rejects(
        owner.inventory.openingStock({
          itemId: item.id,
          godownId: godown.id,
          qtyMilli: 2500,
          date: "2026-05-01",
          mutationId: uuidv7(),
        }),
        status(409),
      );
      await assert.rejects(
        owner.items.update(item.id, {
          baseVersion: item.version,
          tracking: { mode: "none" },
        }),
        status(409),
      );
      const { item: updated } = await owner.items.update(item.id, {
        baseVersion: item.version,
        image: null,
        customFields: [{ ...customFields[0]!, name: "Finish" }],
      });
      assert.equal(updated.image, null);
      assert.deepEqual(updated.tracking, item.tracking);
      assert.equal(updated.customFields[0]?.id, customFields[0]?.id);
      assert.deepEqual(
        (await owner.items.list()).items.find(({ id }) => id === item.id),
        updated,
      );
      const party = await contact();
      await assert.rejects(
        owner.transactions.create(
          invoiceInput(party.id, {
            lines: [
              { id: uuidv7(), itemId: item.id, qtyMilli: 1000, ratePaise: 10000, gstRateBp: 0 },
            ],
          }),
        ),
        status(409),
      );
      assert.equal((await owner.parties.balance(party.id)).balancePaise, 0);

      const serial = { id: uuidv7(), number: "IMEI-001", openingGodownId: "main" };
      const serialTracking = { mode: "serial", serials: [serial] } as const;
      const { item: serialItem } = await owner.items.create({
        id: uuidv7(),
        name: "Serial item",
        tracking: { ...serialTracking, serials: [serial] },
      });
      assert.deepEqual(serialItem.tracking, serialTracking);
      assert.throws(
        () =>
          owner.items.update(serialItem.id, {
            baseVersion: serialItem.version,
            tracking: {
              mode: "serial",
              serials: [serial, { ...serial, id: uuidv7(), number: "imei-001" }],
            },
          }),
        { name: "ZodError" },
      );
      await assert.rejects(
        owner.items.create({
          id: uuidv7(),
          name: "Tracked service",
          type: "service",
          tracking: { ...serialTracking, serials: [serial] },
        }),
        status(400),
      );
    });

    await t.test("batch opening, transfers and removal preserve the stock ledger", async () => {
      const { item } = await owner.items.create({
        id: uuidv7(),
        name: "Ledger batch product",
        tracking: { mode: "batch", batches: [] },
      });
      const { godown } = await owner.inventory.createGodown({
        mutationId: uuidv7(),
        name: "Batch transfer godown",
      });
      const batchId = uuidv7();
      const date = "2026-05-01";
      const create = {
        action: "save",
        itemId: item.id,
        baseVersion: item.version,
        mutationId: uuidv7(),
        batch: {
          id: batchId,
          number: "LOT-A",
          openingDate: date,
          expiresOn: "2026-06-01",
          openingAllocations: [{ godownId: "main", qtyMilli: 4000 }],
          salePricePaise: 2000,
          purchasePricePaise: 1000,
          salePriceIncludesTax: false,
        },
      } as const;
      const opened = await owner.inventory.mutateBatch({
        ...create,
        batch: { ...create.batch, openingAllocations: [...create.batch.openingAllocations] },
      });
      assert.equal(opened.batch.totalQtyMilli, 4000);
      assert.equal(opened.batch.salePriceIncludesTax, false);
      assert.equal(opened.movements[0]?.batchId, batchId);
      const edit = await owner.inventory.mutateBatch({
        ...create,
        baseVersion: opened.itemVersion,
        mutationId: uuidv7(),
        batch: {
          ...create.batch,
          number: "LOT-A Edited",
          openingAllocations: [...create.batch.openingAllocations],
        },
      });
      assert.equal(edit.batch.createdAt, opened.batch.createdAt);
      assert.deepEqual(edit.movements, []);
      await assert.rejects(outsider.inventory.listBatches({ itemId: item.id }), status(404));
      const transfer = {
        action: "transfer",
        itemId: item.id,
        batchId,
        date,
        mutationId: uuidv7(),
        fromGodownId: "main",
        toGodownId: godown.id,
        qtyMilli: 1500,
      } as const;
      const moved = await owner.inventory.mutateBatch(transfer);
      assert.deepEqual(await owner.inventory.mutateBatch(transfer), moved);
      assert.deepEqual(moved.batch.balances, [
        { godownId: "main", qtyMilli: 2500 },
        { godownId: godown.id, qtyMilli: 1500 },
      ]);
      await assert.rejects(
        owner.inventory.mutateBatch({
          ...transfer,
          mutationId: uuidv7(),
          qtyMilli: 3000,
        }),
        status(409),
      );
      const searched = await owner.inventory.listBatches({
        itemId: item.id,
        search: "lot-a edited",
      });
      assert.equal(searched.batches[0]?.totalQtyMilli, 4000);
      assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, 4000);
      await assert.rejects(
        owner.items.update(item.id, {
          baseVersion: edit.itemVersion,
          tracking: { mode: "batch", batches: [] },
        }),
        status(409),
      );
      const archive = {
        action: "archive",
        itemId: item.id,
        batchId,
        date,
        mutationId: uuidv7(),
        baseVersion: edit.itemVersion,
      } as const;
      await assert.rejects(owner.inventory.mutateBatch(archive), status(409));
      const archived = await owner.inventory.mutateBatch({ ...archive, writeOffStock: true });
      assert.equal(archived.batch.totalQtyMilli, 0);
      assert.ok(archived.batch.archivedAt);
      assert.deepEqual((await owner.inventory.listBatches({ itemId: item.id })).batches, []);
      assert.equal(
        (await owner.inventory.listBatches({ itemId: item.id, status: "archived" })).batches.length,
        1,
      );
      const { movements } = await owner.inventory.history({ itemId: item.id });
      assert.equal(movements.length, 5);
      assert.ok(movements.every((movement) => movement.batchId === batchId));
    });

    await t.test("item settings are tenant-scoped, versioned and replay-safe", async () => {
      const baseline = await owner.itemSettings.current();
      assert.equal(baseline.itemSettings.version, 0);
      assert.equal(baseline.itemSettings.values.expiryAlertDays, 30);
      const field = { id: uuidv7(), name: "Finish", archived: false };
      const save = {
        baseVersion: 0,
        mutationId: uuidv7(),
        changes: { expiryAlertDays: 60, showDiscountOnMrp: true, customFields: [field] },
      };
      const saved = await owner.itemSettings.patch(save);
      assert.equal(saved.itemSettings.version, 1);
      assert.equal(saved.itemSettings.values.expiryAlertDays, 60);
      assert.equal(saved.itemSettings.values.batchingEnabled, true);
      assert.equal((await outsider.itemSettings.current()).itemSettings.version, 0);
      await assert.rejects(
        owner.itemSettings.patch({ ...save, mutationId: uuidv7() }),
        status(409),
      );
      await assert.rejects(
        owner.itemSettings.patch({
          baseVersion: 1,
          mutationId: uuidv7(),
          changes: { customFields: [{ ...field, id: uuidv7(), name: "finish" }] },
        }),
        status(400),
      );
      const next = await owner.itemSettings.patch({
        baseVersion: 1,
        mutationId: uuidv7(),
        changes: { customFields: [{ ...field, archived: true }] },
      });
      assert.equal(next.itemSettings.version, 2);
      assert.deepEqual(next.itemSettings.values.customFields, [{ ...field, archived: true }]);
      assert.deepEqual(await owner.itemSettings.patch(save), saved);
      assert.deepEqual(await owner.itemSettings.current(), next);
    });

    await t.test("split batch sales, returns and cancellation preserve each location", async () => {
      const { item } = await owner.items.create({
        id: uuidv7(),
        name: "Split voucher item",
        tracking: { mode: "batch", batches: [] },
      });
      const { godown } = await owner.inventory.createGodown({
        mutationId: uuidv7(),
        name: "Split voucher godown",
      });
      const batchId = uuidv7();
      await owner.inventory.mutateBatch({
        action: "save",
        mutationId: uuidv7(),
        itemId: item.id,
        baseVersion: item.version,
        batch: {
          id: batchId,
          number: "SPLIT",
          openingDate: "2026-05-01",
          openingAllocations: [
            { godownId: "main", qtyMilli: 1000 },
            { godownId: godown.id, qtyMilli: 3000 },
          ],
        },
      });
      const party = await contact();
      const allocations = [
        { godownId: "main", batchId, qtyMilli: 1000 },
        { godownId: godown.id, batchId, qtyMilli: 1000 },
      ];
      const line = { id: uuidv7(), itemId: item.id, qtyMilli: 2000, ratePaise: 1000, gstRateBp: 0 };
      const balance = async () =>
        (await owner.inventory.listBatches({ itemId: item.id })).batches[0]?.balances.map(
          (row) => row.qtyMilli,
        );
      await assert.rejects(
        owner.transactions.create(
          invoiceInput(party.id, {
            lines: [{ ...line, stockAllocations: [{ ...allocations[0]!, qtyMilli: 2000 }] }],
          }),
        ),
        status(409),
      );
      assert.deepEqual(await balance(), [1000, 3000]);
      const sale = await owner.transactions.create(
        invoiceInput(party.id, { lines: [{ ...line, stockAllocations: allocations }] }),
      );
      assert.deepEqual(await balance(), [0, 2000]);
      assert.equal((await owner.parties.balance(party.id)).balancePaise, 2000);
      const request = {
        id: uuidv7(),
        mutationId: uuidv7(),
        sourceId: sale.transaction.id,
        number: number(),
        date: "2026-05-02",
        lines: [
          {
            id: uuidv7(),
            sourceLineId: line.id,
            qtyMilli: 500,
            stockAllocations: [{ ...allocations[1]!, qtyMilli: 500 }],
          },
        ],
      };
      const returned = await owner.transactions.createReturn(request);
      assert.deepEqual(await balance(), [0, 2500]);
      assert.equal((await owner.parties.balance(party.id)).balancePaise, 1500);
      await cancel(returned.transaction.id);
      await cancel(sale.transaction.id);
      assert.deepEqual(await balance(), [1000, 3000]);
      assert.equal((await owner.parties.balance(party.id)).balancePaise, 0);
    });

    await t.test(
      "alternate-unit sale snapshots conversion through returns and cancellation",
      async () => {
        const { item } = await owner.items.create({
          id: uuidv7(),
          name: "Converted stock",
          unit: "PCS",
          alternativeUnit: { unit: "UNT", primaryQtyMilli: 500 },
        });
        await owner.inventory.openingStock({
          mutationId: uuidv7(),
          itemId: item.id,
          godownId: "main",
          qtyMilli: 2000,
          date: "2026-05-01",
        });
        const party = await contact();
        const line = {
          id: uuidv7(),
          itemId: item.id,
          qtyMilli: 1000,
          sellingUnit: "UNT",
          ratePaise: 1000,
          gstRateBp: 0,
          stockAllocations: [{ godownId: "main", batchId: null, qtyMilli: 500 }],
        };
        const request = invoiceInput(party.id, { lines: [line] });
        const sale = await owner.transactions.create(request);
        assert.deepEqual(await owner.transactions.create(request), sale);
        assert.equal(sale.transaction.lines[0]?.unitSnapshot, "UNT");
        assert.equal(sale.transaction.lines[0]?.primaryUnitSnapshot, "PCS");
        assert.equal(sale.transaction.lines[0]?.primaryQtyPerUnitMilli, 500);
        assert.equal(sale.transaction.lines[0]?.stockQtyMilli, 500);
        assert.equal(sale.transaction.totals.totalPaise, 1000);
        const stock = async () =>
          (await owner.inventory.balances({ itemId: item.id })).totalQtyMilli;
        assert.equal(await stock(), 1500);
        await assert.rejects(
          owner.transactions.create(
            invoiceInput(party.id, {
              lines: [
                {
                  ...line,
                  id: uuidv7(),
                  qtyMilli: 1,
                  stockAllocations: [{ godownId: "main", batchId: null, qtyMilli: 1 }],
                },
              ],
            }),
          ),
          status(400),
        );
        await owner.items.update(item.id, {
          baseVersion: item.version,
          alternativeUnit: { unit: "UNT", primaryQtyMilli: 2000 },
        });
        const returned = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: sale.transaction.id,
          number: number(),
          date: "2026-05-02",
          lines: [{ id: uuidv7(), sourceLineId: line.id, qtyMilli: 500 }],
        });
        assert.equal(returned.transaction.lines[0]?.stockQtyMilli, 250);
        assert.equal(returned.transaction.totals.totalPaise, 500);
        assert.equal(await stock(), 1750);
        await cancel(returned.transaction.id);
        assert.equal(await stock(), 1500);
        await cancel(sale.transaction.id);
        assert.equal(await stock(), 2000);
        assert.equal((await owner.parties.balance(party.id)).balancePaise, 0);
        await assert.rejects(
          owner.transactions.create(
            invoiceInput(party.id, {
              lines: [{ ...line, id: uuidv7(), sellingUnit: "INVALID" }],
            }),
          ),
          status(400),
        );
        await assert.rejects(
          owner.transactions.create(
            invoiceInput(party.id, {
              lines: [
                {
                  ...line,
                  id: uuidv7(),
                  stockAllocations: [{ godownId: "main", batchId: null, qtyMilli: 1000 }],
                },
              ],
            }),
          ),
          status(400),
        );
      },
    );

    await t.test(
      "serial stock sales serialize consumption and reverse exact identities",
      async () => {
        const serials = [
          { id: uuidv7(), number: "SN-A", openingGodownId: "main" },
          { id: uuidv7(), number: "SN-B", openingGodownId: "main" },
        ];
        const { item } = await owner.items.create({
          id: uuidv7(),
          name: "Serial sales",
          tracking: { mode: "serial", serials },
        });
        assert.equal(
          (await owner.inventory.listSerials({ itemId: item.id })).serials[0]?.status,
          "unposted",
        );
        await assert.rejects(outsider.inventory.listSerials({ itemId: item.id }), status(404));
        const opening = {
          itemId: item.id,
          serialIds: serials.map((row) => row.id),
          date: "2026-05-01",
          mutationId: uuidv7(),
        };
        const opened = await owner.inventory.postSerialOpening(opening);
        assert.deepEqual(await owner.inventory.postSerialOpening(opening), opened);
        await assert.rejects(
          owner.inventory.postSerialOpening({ ...opening, mutationId: uuidv7() }),
          status(409),
        );
        assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, 2000);
        await assert.rejects(
          owner.items.update(item.id, {
            baseVersion: item.version,
            tracking: { mode: "serial", serials: [] },
          }),
          status(409),
        );
        const party = await contact();
        const line = {
          id: uuidv7(),
          itemId: item.id,
          qtyMilli: 1000,
          ratePaise: 1000,
          gstRateBp: 0,
          serialSelections: [{ serialId: serials[0]!.id, godownId: "main" }],
        };
        const first = invoiceInput(party.id, { lines: [line] });
        const second = invoiceInput(party.id, { lines: [{ ...line, id: uuidv7() }] });
        const results = await Promise.allSettled([
          owner.transactions.create(first),
          owner.transactions.create(second),
        ]);
        const successful = results.filter((result) => result.status === "fulfilled");
        assert.equal(successful.length, 1);
        const failed = results.find((result) => result.status === "rejected");
        assert.ok(failed?.status === "rejected" && status(409)(failed.reason));
        const sale = successful[0]!;
        if (sale.status !== "fulfilled") throw new Error("Expected a posted sale");
        const source = sale.value.transaction;
        assert.deepEqual(source.lines[0]?.serialNumbersSnapshot, [
          { serialId: serials[0]!.id, number: "SN-A" },
        ]);
        assert.equal(
          (await owner.inventory.listSerials({ itemId: item.id })).serials[0]?.status,
          "out",
        );
        await assert.rejects(
          owner.transactions.createReturn({
            id: uuidv7(),
            mutationId: uuidv7(),
            sourceId: source.id,
            date: "2026-05-02",
            number: number(),
            lines: [
              {
                id: uuidv7(),
                sourceLineId: source.lines[0]!.id,
                qtyMilli: 1000,
                serialSelections: [{ serialId: serials[1]!.id, godownId: "main" }],
              },
            ],
          }),
          status(409),
        );
        const returned = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: source.id,
          date: "2026-05-02",
          number: number(),
          lines: [{ id: uuidv7(), sourceLineId: source.lines[0]!.id, qtyMilli: 1000 }],
        });
        assert.equal(
          (await owner.inventory.listSerials({ itemId: item.id })).serials[0]?.status,
          "available",
        );
        const resale = await owner.transactions.create(
          invoiceInput(party.id, {
            date: "2026-05-03",
            lines: [{ ...line, id: uuidv7() }],
          }),
        );
        await assert.rejects(cancel(returned.transaction.id), status(409));
        await cancel(resale.transaction.id);
        await cancel(returned.transaction.id);
        await cancel(source.id);
        assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, 2000);
        assert.equal((await owner.parties.balance(party.id)).balancePaise, 0);
        const { godown: wrongGodown } = await owner.inventory.createGodown({
          mutationId: uuidv7(),
          name: "Serial wrong location",
        });
        await assert.rejects(
          owner.transactions.create(
            invoiceInput(party.id, {
              date: "2026-05-11",
              lines: [
                {
                  ...line,
                  id: uuidv7(),
                  serialSelections: [{ serialId: serials[0]!.id, godownId: wrongGodown.id }],
                },
              ],
            }),
          ),
          status(409),
        );
        const multiLine = {
          ...line,
          id: uuidv7(),
          qtyMilli: 2000,
          serialSelections: serials.map((serial) => ({ serialId: serial.id, godownId: "main" })),
        };
        const multi = await owner.transactions.create(
          invoiceInput(party.id, {
            date: "2026-05-11",
            lines: [multiLine],
          }),
        );
        const partialInput = {
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: multi.transaction.id,
          date: "2026-05-12",
          number: number(),
          lines: [{ id: uuidv7(), sourceLineId: multiLine.id, qtyMilli: 1000 }],
        };
        await assert.rejects(owner.transactions.createReturn(partialInput), status(400));
        const partial = await owner.transactions.createReturn({
          ...partialInput,
          id: uuidv7(),
          mutationId: uuidv7(),
          number: number(),
          lines: [
            { ...partialInput.lines[0]!, serialSelections: [multiLine.serialSelections[1]!] },
          ],
        });
        assert.deepEqual(partial.transaction.lines[0]?.serialNumbersSnapshot, [
          { serialId: serials[1]!.id, number: "SN-B" },
        ]);
        assert.deepEqual(
          (await owner.inventory.listSerials({ itemId: item.id })).serials.map((row) => row.status),
          ["out", "available"],
        );
        const history = await owner.inventory.history({ itemId: item.id });
        assert.ok(
          history.movements.every((row) => serials.some((serial) => serial.id === row.serialId)),
        );
      },
    );

    await t.test(
      "purchase unit conversion connects batches, supplier returns and sales",
      async () => {
        const { godown } = await owner.inventory.createGodown({
          mutationId: uuidv7(),
          name: "Purchase batch location",
        });
        const batchId = uuidv7();
        const { item } = await owner.items.create({
          id: uuidv7(),
          name: "Purchased boxes",
          unit: "PCS",
          alternativeUnit: { unit: "BOX", primaryQtyMilli: 2000 },
          tracking: {
            mode: "batch",
            batches: [
              {
                id: batchId,
                number: "PURCHASE-LOT",
                manufacturedOn: "2026-04-01",
                expiresOn: "2027-04-01",
                purchasePricePaise: 1000,
              },
            ],
          },
        });
        const supplier = await contact();
        const customer = await contact();
        const received = { godownId: godown.id, batchId, qtyMilli: 10_000 };
        const purchaseLine = {
          id: uuidv7(),
          itemId: item.id,
          qtyMilli: 5000,
          sellingUnit: "BOX",
          ratePaise: 2000,
          gstRateBp: 0,
          stockAllocations: [received],
        };
        const input = invoiceInput(supplier.id, { kind: "purchase", lines: [purchaseLine] });
        const purchase = await owner.transactions.create(input);
        assert.deepEqual(await owner.transactions.create(input), purchase);
        assert.equal(purchase.transaction.lines[0]?.stockQtyMilli, 10_000);
        assert.equal(purchase.transaction.lines[0]?.unitSnapshot, "BOX");
        assert.equal(purchase.transaction.lines[0]?.batchSnapshots?.[0]?.number, "PURCHASE-LOT");
        assert.equal(purchase.transaction.lines[0]?.batchSnapshots?.[0]?.purchasePricePaise, 1000);
        assert.equal((await owner.parties.balance(supplier.id)).balancePaise, -10_000);
        const stock = async () =>
          (await owner.inventory.balances({ itemId: item.id, godownId: godown.id })).totalQtyMilli;
        const changedBatch = await owner.inventory.mutateBatch({
          action: "save",
          itemId: item.id,
          mutationId: uuidv7(),
          baseVersion: item.version,
          batch: {
            id: batchId,
            number: "RENAMED-PURCHASE",
            manufacturedOn: "2026-04-02",
            expiresOn: "2027-05-01",
            purchasePricePaise: 9999,
          },
        });
        assert.equal(
          (await owner.transactions.get(purchase.transaction.id)).transaction.lines[0]
            ?.batchSnapshots?.[0]?.number,
          "PURCHASE-LOT",
        );
        const sale = await owner.transactions.create(
          invoiceInput(customer.id, {
            date: "2026-05-02",
            lines: [
              {
                id: uuidv7(),
                itemId: item.id,
                qtyMilli: 3000,
                ratePaise: 1000,
                gstRateBp: 0,
                stockAllocations: [{ ...received, qtyMilli: 3000 }],
              },
            ],
          }),
        );
        assert.equal(await stock(), 7000);
        await assert.rejects(cancel(purchase.transaction.id), status(409));
        assert.equal(await stock(), 7000);
        const returned = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: purchase.transaction.id,
          date: "2026-05-03",
          number: number(),
          lines: [{ id: uuidv7(), sourceLineId: purchaseLine.id, qtyMilli: 1000 }],
        });
        assert.equal(returned.transaction.kind, "purchase-return");
        assert.equal(returned.transaction.lines[0]?.stockQtyMilli, 2000);
        assert.equal(await stock(), 5000);
        assert.equal((await owner.parties.balance(supplier.id)).balancePaise, -8000);
        await assert.rejects(
          owner.inventory.mutateBatch({
            action: "archive",
            itemId: item.id,
            batchId,
            baseVersion: changedBatch.itemVersion,
            date: "2026-05-04",
            mutationId: uuidv7(),
            writeOffStock: true,
          }),
          status(409),
        );
        await cancel(returned.transaction.id);
        await cancel(sale.transaction.id);
        await cancel(purchase.transaction.id);
        assert.equal(await stock(), 0);
        assert.equal((await owner.parties.balance(supplier.id)).balancePaise, 0);
      },
    );

    await t.test(
      "serial purchases receive identities once and supplier returns check availability",
      async () => {
        const { godown } = await owner.inventory.createGodown({
          mutationId: uuidv7(),
          name: "Serial receiving location",
        });
        const serials = [
          { id: uuidv7(), number: "RECEIVE-A", openingGodownId: godown.id },
          { id: uuidv7(), number: "RECEIVE-B", openingGodownId: godown.id },
        ];
        const { item } = await owner.items.create({
          id: uuidv7(),
          name: "Serial receipt",
          tracking: { mode: "serial", serials },
        });
        const supplier = await contact();
        const customer = await contact();
        const selections = serials.map((serial) => ({ serialId: serial.id, godownId: godown.id }));
        const line = {
          id: uuidv7(),
          itemId: item.id,
          qtyMilli: 2000,
          ratePaise: 1000,
          gstRateBp: 0,
          serialSelections: selections,
        };
        const input = invoiceInput(supplier.id, { kind: "purchase", lines: [line] });
        const purchase = await owner.transactions.create(input);
        assert.deepEqual(await owner.transactions.create(input), purchase);
        assert.ok(
          (await owner.inventory.listSerials({ itemId: item.id })).serials.every(
            (row) => row.status === "available" && row.godownId === godown.id,
          ),
        );
        await assert.rejects(
          owner.transactions.create(
            invoiceInput(supplier.id, {
              kind: "purchase",
              lines: [{ ...line, id: uuidv7() }],
            }),
          ),
          status(409),
        );
        const sale = await owner.transactions.create(
          invoiceInput(customer.id, {
            date: "2026-05-02",
            lines: [
              {
                ...line,
                id: uuidv7(),
                qtyMilli: 1000,
                serialSelections: [selections[0]!],
              },
            ],
          }),
        );
        const returnInput = {
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: purchase.transaction.id,
          date: "2026-05-03",
          number: number(),
          lines: [
            {
              id: uuidv7(),
              sourceLineId: line.id,
              qtyMilli: 1000,
              serialSelections: [selections[0]!],
            },
          ],
        };
        await assert.rejects(owner.transactions.createReturn(returnInput), status(409));
        const returned = await owner.transactions.createReturn({
          ...returnInput,
          id: uuidv7(),
          mutationId: uuidv7(),
          number: number(),
          lines: [{ ...returnInput.lines[0]!, serialSelections: [selections[1]!] }],
        });
        assert.equal(returned.transaction.kind, "purchase-return");
        assert.equal((await owner.parties.balance(supplier.id)).balancePaise, -1000);
        assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, 0);
        await cancel(returned.transaction.id);
        await cancel(sale.transaction.id);
        await cancel(purchase.transaction.id);
        assert.equal((await owner.parties.balance(supplier.id)).balancePaise, 0);
        assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, 0);
      },
    );

    await t.test("catalogue metadata persists and service vouchers never move stock", async () => {
      const categoryInput = { name: "Services", mutationId: uuidv7() };
      const { category } = await owner.items.createCategory(categoryInput);
      assert.deepEqual(await owner.items.createCategory(categoryInput), { category });
      assert.equal((await owner.items.categories()).categories[0]?.id, category.id);
      assert.deepEqual((await outsider.items.categories()).categories, []);
      await assert.rejects(
        outsider.items.create({
          id: uuidv7(),
          name: "Cross-business assignment",
          categoryId: category.id,
        }),
        status(400),
      );

      const customField = { id: uuidv7(), name: "Coverage", value: "On-site" };
      const { item } = await owner.items.create({
        id: uuidv7(),
        name: "Synthetic installation",
        type: "service",
        categoryId: category.id,
        sku: " INSTALL-01 ",
        description: " Installation visit ",
        showInOnlineStore: true,
        hsn: "9983",
        unit: "UNT",
        customFields: [customField],
        salesDiscount: { kind: "fixed", amountPaise: 0 },
        image: { kind: "placeholder" },
      });
      assert.equal(item.type, "service");
      assert.equal(item.sku, "INSTALL-01");
      assert.equal(item.description, "Installation visit");
      assert.equal(item.showInOnlineStore, true);
      assert.equal(item.categoryId, category.id);
      assert.deepEqual((await owner.inventory.searchItems({ itemId: item.id })).items[0], {
        ...item, lowStock: false, stockQtyMilli: 0,
      });
      assert.equal((await outsider.inventory.searchItems({ itemId: item.id })).totalCount, 0);
      for (const changes of [
        { alternativeUnit: { unit: "BOX", primaryQtyMilli: 1000 } },
        { lowStockAtMilli: 0 },
      ]) await assert.rejects(owner.items.update(item.id, { baseVersion: item.version, ...changes }), status(400));
      await assert.rejects(
        owner.items.create({ id: uuidv7(), name: "Duplicate SKU", sku: "install-01" }),
        status(409),
      );
      await outsider.items.create({ id: uuidv7(), name: "Independent SKU", sku: "install-01" });
      await assert.rejects(
        owner.items.updateCategory(category.id, {
          mutationId: uuidv7(),
          baseVersion: 1,
          archived: true,
        }),
        status(409),
      );

      const updated = await owner.items.update(item.id, {
        baseVersion: item.version,
        categoryId: null,
        description: null,
      });
      assert.equal(updated.item.type, "service");
      assert.equal(updated.item.sku, "INSTALL-01");
      assert.equal(updated.item.categoryId, null);
      assert.equal(updated.item.showInOnlineStore, true);
      assert.deepEqual(updated.item.customFields, [customField]);
      assert.deepEqual(updated.item.image, { kind: "placeholder" });
      assert.deepEqual(updated.item.salesDiscount, { kind: "fixed", amountPaise: 0 });
      const cleared = (await owner.items.update(item.id, {
        baseVersion: updated.item.version, sku: null, hsn: "", image: null,
        showInOnlineStore: false, customFields: [], salesDiscount: null,
      })).item;
      assert.deepEqual((await owner.inventory.searchItems({ itemId: item.id })).items[0], {
        ...cleared, lowStock: false, stockQtyMilli: 0,
      });
      assert.equal(cleared.sku, null);
      assert.equal(cleared.hsn, "");
      assert.equal(cleared.description, null);
      assert.equal(cleared.image, null);
      assert.equal(cleared.showInOnlineStore, false);
      assert.deepEqual(cleared.customFields, []);
      assert.equal(cleared.salesDiscount, null);
      assert.equal(cleared.unit, "UNT");
      const archived = await owner.items.updateCategory(category.id, {
        mutationId: uuidv7(),
        baseVersion: 1,
        archived: true,
      });
      assert.equal(archived.category.archived, true);
      await assert.rejects(
        owner.items.update(item.id, { baseVersion: cleared.version, categoryId: category.id }),
        status(400),
      );

      const movement = {
        itemId: item.id,
        godownId: "main",
        qtyMilli: 1000,
        date: "2026-05-01",
        mutationId: uuidv7(),
      };
      await assert.rejects(owner.inventory.openingStock(movement), status(400));
      await assert.rejects(owner.inventory.adjustStock(movement), status(400));
      const party = await contact();
      const sale = await owner.transactions.create(
        invoiceInput(party.id, {
          lines: [
            { id: uuidv7(), itemId: item.id, qtyMilli: 1000, ratePaise: 10000, gstRateBp: 0 },
          ],
        }),
      );
      assert.equal(sale.transaction.lines[0]?.itemTypeSnapshot, "service");
      await assert.rejects(
        owner.items.update(item.id, { baseVersion: cleared.version, type: "product" }),
        status(409),
      );
      assert.equal((await owner.parties.balance(party.id)).balancePaise, 10000);
      await cancel(sale.transaction.id);
      assert.equal((await owner.parties.balance(party.id)).balancePaise, 0);
      assert.deepEqual((await owner.inventory.history({ itemId: item.id })).movements, []);
      const catalogue = await owner.inventory.listItems();
      assert.equal(catalogue.items.find((row) => row.id === item.id)?.type, "service");
      const spec = (await fetch(baseUrl + "/openapi.json").then((response) => response.json())) as {
        paths: Record<string, Record<string, unknown>>;
      };
      assert.ok(spec.paths["/items/categories"]?.get);
      assert.ok(spec.paths["/items/categories"]?.post);
      assert.ok(spec.paths["/items/categories/{id}"]?.patch);
    });
    await t.test("item tax defaults are independent and posted invoice amounts remain fixed", async () => {
      const id = uuidv7();
      await withTenant(a, async (tx) => {
        await tx.insert(items).values({
          businessId: a, id, name: "Legacy item tax fixture", type: "product",
          salePricePaise: 11800, purchasePricePaise: 10000, gstRateBp: 1800, priceIsInclusive: 1,
        });
      });
      const find = async () => (await owner.inventory.searchItems({ itemId: id })).items[0]!;
      const legacy = await find();
      assert.equal(legacy.salePriceIncludesTax, true);
      assert.equal(legacy.purchasePriceIncludesTax, true);
      assert.equal(legacy.mrpPaise, null);
      for (const mrpPaise of [-1, 2.5]) {
        const invalid = await fetch(baseUrl + "/items/" + id, {
          method: "PATCH",
          headers: { authorization: "Bearer " + token, "content-type": "application/json" },
          body: JSON.stringify({ baseVersion: legacy.version, mrpPaise }),
        });
        assert.equal(invalid.status, 400);
      }
      await assert.rejects(owner.items.create({ id: uuidv7(), name: "Service MRP", type: "service", mrpPaise: 100 }), status(400));
      await owner.inventory.openingStock({ itemId: id, godownId: "main", date: "2026-05-01", qtyMilli: 5000, mutationId: uuidv7() });
      const requested = { baseVersion: legacy.version, mutationId: uuidv7(), purchasePriceIncludesTax: false, mrpPaise: 15000 };
      const result = await owner.items.update(id, requested);
      assert.deepEqual(await owner.items.update(id, requested), result);
      assert.equal((await find()).mrpPaise, 15000);

      const party = await contact();
      const preview = (kind: "sale" | "purchase") => owner.transactions.preview({
        id: uuidv7(), kind, partyId: party.id, date: "2026-05-01",
        lines: [{ id: uuidv7(), itemId: id, qtyMilli: 1000 }],
      });
      const sale = await preview("sale");
      const purchase = await preview("purchase");
      assert.equal(sale.input.lines[0]?.rateIsInclusive, true);
      assert.equal(purchase.input.lines[0]?.rateIsInclusive, false);
      assert.equal(sale.invoice.totals.totalPaise, 11800);
      assert.equal(purchase.invoice.totals.totalPaise, 11800);
      const postedSale = await owner.transactions.create({ ...sale.input, number: number(), mutationId: uuidv7() });
      const postedPurchase = await owner.transactions.create({ ...purchase.input, number: number(), mutationId: uuidv7() });

      const updated = await owner.items.update(id, {
        baseVersion: result.item.version, salePriceIncludesTax: false, purchasePriceIncludesTax: true, mrpPaise: null,
      });
      assert.equal(updated.item.priceIsInclusive, 0);
      assert.equal(updated.item.mrpPaise, null);
      assert.equal((await preview("sale")).invoice.totals.totalPaise, 13924);
      const inclusivePurchase = await preview("purchase");
      assert.equal(inclusivePurchase.invoice.totals.totalPaise, 10000);
      assert.equal(inclusivePurchase.invoice.totals.cgstPaise + inclusivePurchase.invoice.totals.sgstPaise, 1525);
      const corrected = await owner.transactions.create({
        ...inclusivePurchase.input, number: number(), mutationId: uuidv7(),
      });
      assert.equal(corrected.transaction.totals.totalPaise, 10000);;
      for (const { transaction } of [postedSale, postedPurchase]) {
        const saved = (await owner.transactions.get(transaction.id)).transaction;
        assert.deepEqual(saved.lines, transaction.lines);
        assert.deepEqual(saved.totals, transaction.totals);
      }
    });

    await t.test("stock-to-batch conversion preserves each godown and routes older invoice movements", async () => {
      const { item } = await owner.items.create({ id: uuidv7(), name: "Batch conversion fixture" });
      const { godown } = await owner.inventory.createGodown({
        name: "Batch conversion godown",
        mutationId: uuidv7(),
      });
      for (const [godownId, qtyMilli] of [["main", 10000], [godown.id, 5000]] as const) {
        await owner.inventory.openingStock({
          itemId: item.id, godownId, qtyMilli, date: "2026-05-01", mutationId: uuidv7(),
        });
      }
      assert.deepEqual(await owner.items.activity(item.id), { hasStockActivity: true, hasInvoiceActivity: false });
      await assert.rejects(outsider.items.activity(item.id), status(404));
      const party = await contact();
      async function sale(qtyMilli: number) {
        const line = { id: uuidv7(), itemId: item.id, qtyMilli, ratePaise: 5000, gstRateBp: 0 };
        const invoice = await owner.transactions.create(invoiceInput(party.id, { date: "2026-05-02", lines: [line] }));
        return { line, invoice: invoice.transaction };
      }
      const original = await sale(2000);
      const editable = await sale(3000);
      const batchId = uuidv7();
      const request = {
        action: "convert" as const, itemId: item.id, baseVersion: item.version,
        batch: { id: batchId, number: "Converted stock" }, date: "2026-05-03", mutationId: uuidv7(),
      };
      await assert.rejects(outsider.inventory.mutateBatch(request), status(404));
      const priced = await owner.items.patchPricing(item.id, {
        baseVersion: 0, mutationId: uuidv7(),
        wholesale: { pricePaise: 4000, minQtyMilli: 2000, priceIncludesTax: false },
      });
      await assert.rejects(owner.inventory.mutateBatch(request), status(409));
      await owner.items.patchPricing(item.id, {
        baseVersion: priced.pricing.version, mutationId: uuidv7(), wholesale: null,
      });
      await assert.rejects(owner.inventory.mutateBatch({ ...request, date: "2026-05-01" }), status(409));
      const converted = await owner.inventory.mutateBatch(request);
      assert.deepEqual(await owner.inventory.mutateBatch(request), converted);
      assert.equal(converted.itemVersion, item.version + 1);
      assert.equal(converted.movements.length, 4);
      assert.ok(converted.movements.every((row) => row.reason === "batch_conversion"));
      assert.equal(converted.batch.totalQtyMilli, 10000);
      assert.deepEqual(converted.batch.balances, [
        { godownId: "main", qtyMilli: 5000 },
        { godownId: godown.id, qtyMilli: 5000 },
      ]);
      assert.deepEqual((await owner.transactions.get(original.invoice.id)).transaction.lines, original.invoice.lines);
      const cancelRequest = { id: uuidv7(), mutationId: uuidv7(), date: "2026-05-02", reason: "Batch conversion test" };
      await assert.rejects(owner.transactions.cancel(original.invoice.id, cancelRequest), status(409));
      assert.deepEqual((await owner.transactions.get(original.invoice.id)).transaction, original.invoice);
      const returned = await owner.transactions.createReturn({
        id: uuidv7(), mutationId: uuidv7(), sourceId: original.invoice.id, date: "2026-05-04",
        number: number(), lines: [{ id: uuidv7(), sourceLineId: original.line.id, qtyMilli: 1000 }],
      });
      const quantity = async () => (await owner.inventory.listBatches({ itemId: item.id })).batches[0]?.totalQtyMilli;
      assert.equal(await quantity(), 11000);
      await owner.transactions.cancel(returned.transaction.id, { ...cancelRequest, date: "2026-05-05" });
      await cancel(original.invoice.id);
      assert.equal(await quantity(), 12000);

      const revision = await owner.transactions.revise(editable.invoice.id, {
        id: uuidv7(), mutationId: uuidv7(), effectiveDate: "2026-05-10", baseVersion: 1, reason: "Convert then revise",
        invoice: { supplyType: "intra", lines: [{ ...editable.line, qtyMilli: 4000 }] },
      });
      assert.equal(revision.transaction.lines[0]?.stockAllocations?.[0]?.batchId, batchId);
      assert.equal(await quantity(), 11000);
      await cancel(editable.invoice.id);
      assert.equal(await quantity(), 15000);
      assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, 15000);
      await assert.rejects(owner.inventory.mutateBatch({
        action: "archive", itemId: item.id, batchId, date: "2026-05-10",
        baseVersion: converted.itemVersion, mutationId: uuidv7(), writeOffStock: true,
      }), status(409));
    });

    await t.test("unused item type and unit are editable, then invoice and stock history lock them", async () => {
      const { item } = await owner.items.create({
        id: uuidv7(),
        name: "Lifecycle conversion fixture",
        unit: "PCS",
        alternativeUnit: { unit: "BOX", primaryQtyMilli: 12000 },
        lowStockAtMilli: 1000,
      });
      const convert = { baseVersion: item.version, type: "service" as const };
      await assert.rejects(owner.items.update(item.id, convert), status(400));
      await assert.rejects(
        owner.items.update(item.id, { ...convert, lowStockAtMilli: null }),
        status(400),
      );
      const request = {
        ...convert,
        mutationId: uuidv7(),
        unit: "KGS",
        alternativeUnit: null,
        lowStockAtMilli: null,
      };
      const { item: service } = await owner.items.update(item.id, request);
      assert.equal(service.type, "service");
      assert.equal(service.unit, "KGS");
      assert.equal(service.alternativeUnit, null);
      assert.equal(service.lowStockAtMilli, null);
      assert.deepEqual(await owner.items.update(item.id, request), { item: service });

      const party = await contact();
      const { transaction } = await owner.transactions.create(
        invoiceInput(party.id, {
          lines: [{ id: uuidv7(), itemId: service.id, qtyMilli: 1000, ratePaise: 5000, gstRateBp: 0 }],
        }),
      );
      assert.equal(transaction.lines[0]?.unitSnapshot, "KGS");
      assert.equal(transaction.lines[0]?.itemTypeSnapshot, "service");
      assert.deepEqual((await owner.inventory.history({ itemId: service.id })).movements, []);
      const version = { baseVersion: service.version };
      await assert.rejects(owner.items.update(service.id, { ...version, unit: "PCS" }), status(409));
      await assert.rejects(owner.items.update(service.id, { ...version, type: "product" }), status(409));
      await cancel(transaction.id);
      await assert.rejects(owner.items.update(service.id, { ...version, unit: "PCS" }), status(409));
      const edited = await owner.items.update(service.id, {
        ...version, name: "Updated lifecycle fixture", unit: "KGS", type: "service",
      });
      assert.equal(edited.item.name, "Updated lifecycle fixture");
      const historical = (await owner.transactions.get(transaction.id)).transaction;
      assert.deepEqual(historical.lines, transaction.lines);

      const { item: stocked } = await owner.items.create({ id: uuidv7(), name: "Stock activity fixture" });
      const adjustment = {
        itemId: stocked.id, godownId: "main" as const, date: "2026-05-01", qtyMilli: 2000,
      };
      await owner.inventory.adjustStock({ ...adjustment, mutationId: uuidv7() });
      await owner.inventory.adjustStock({ ...adjustment, qtyMilli: -2000, mutationId: uuidv7() });
      assert.equal((await owner.inventory.balances({ itemId: stocked.id })).totalQtyMilli, 0);
      await assert.rejects(
        owner.items.update(stocked.id, { baseVersion: stocked.version, unit: "KGS" }),
        status(409),
      );
      await assert.rejects(
        owner.items.update(stocked.id, { baseVersion: stocked.version, type: "service" }),
        status(409),
      );
    });

    await t.test("archived items can be found and restored without changing invoice history", async () => {
      let cursor = await owner.sync.pull();
      while (cursor.hasMore) cursor = await owner.sync.pull(cursor.nextSeq);
      const { category } = await owner.items.createCategory({
        name: "Restore fixture category",
        mutationId: uuidv7(),
      });
      const { item } = await owner.items.create({
        id: uuidv7(),
        name: "Restore fixture service",
        sku: "RESTORE-QA",
        type: "service",
        categoryId: category.id,
      });
      const party = await contact();
      const { transaction } = await owner.transactions.create(
        invoiceInput(party.id, {
          lines: [{ id: uuidv7(), itemId: item.id, qtyMilli: 1000, ratePaise: 5000, gstRateBp: 0 }],
        }),
      );
      await owner.items.remove(item.id, { baseVersion: item.version });
      assert.deepEqual((await owner.transactions.get(transaction.id)).transaction, transaction);
      assert.equal((await owner.inventory.searchItems({ itemId: item.id })).totalCount, 0);
      const archived = await owner.inventory.searchItems({
        itemId: item.id,
        status: "archived",
        includeSummary: "true",
      });
      assert.equal(archived.totalCount, 1);
      assert.equal(archived.items[0]?.version, item.version + 1);
      assert.ok(archived.items[0]?.deletedAt);
      assert.ok(!archived.summary?.categoryCounts.some(({ categoryId }) => categoryId === category.id));
      assert.equal((await owner.inventory.searchItems({ itemId: item.id, status: "all" })).totalCount, 1);
      assert.equal((await outsider.inventory.searchItems({ itemId: item.id, status: "all" })).totalCount, 0);
      const restore = { baseVersion: archived.items[0]!.version, mutationId: uuidv7() };
      await assert.rejects(outsider.items.restore(item.id, restore), status(404));
      await assert.rejects(
        owner.items.restore(item.id, { ...restore, baseVersion: item.version }),
        status(409),
      );
      const archivedCategory = await owner.items.updateCategory(category.id, {
        baseVersion: category.version,
        mutationId: uuidv7(),
        archived: true,
      });
      await assert.rejects(owner.items.restore(item.id, restore), status(400));
      await owner.items.updateCategory(category.id, {
        baseVersion: archivedCategory.category.version,
        mutationId: uuidv7(),
        archived: false,
      });
      const replacement = await owner.items.create({
        id: uuidv7(), name: "Replacement SKU fixture", sku: "restore-qa",
      });
      await assert.rejects(owner.items.restore(item.id, restore), status(409));
      await owner.items.remove(replacement.item.id, { baseVersion: replacement.item.version });

      const restored = await owner.items.restore(item.id, restore);
      assert.equal(restored.item.id, item.id);
      assert.equal(restored.item.deletedAt, null);
      assert.equal(restored.item.version, restore.baseVersion + 1);
      assert.deepEqual(await owner.items.restore(item.id, restore), restored);
      await assert.rejects(
        owner.items.restore(item.id, { ...restore, mutationId: uuidv7() }),
        status(409),
      );
      assert.equal((await owner.inventory.searchItems({ itemId: item.id, status: "archived" })).totalCount, 0);
      assert.equal((await owner.inventory.searchItems({ itemId: item.id })).totalCount, 1);
      const events = (await owner.sync.pull(cursor.nextSeq)).changes.filter(({ entityId }) => entityId === item.id);
      assert.deepEqual(events.map(({ op, version }) => [op, version]), [
        ["create", item.version],
        ["delete", restore.baseVersion],
        ["update", restored.item.version],
      ]);
      assert.deepEqual(events[2]?.payload, restored.item);
      assert.deepEqual((await owner.transactions.get(transaction.id)).transaction, transaction);
      assert.equal((await owner.parties.balance(party.id)).balancePaise, 5000);
      assert.deepEqual((await owner.inventory.history({ itemId: item.id })).movements, []);
      await cancel(transaction.id);
    });

    await t.test(
      "opening facts count once, including dates and later addition to legacy parties",
      async () => {
        const p = await contact(1000);
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 1000);
        assert.equal(
          (await owner.parties.balance(p.id, { asOfDate: "2026-03-31" })).balancePaise,
          0,
        );
        const old = await contact();
        const input = {
          mutationId: uuidv7(),
          baseVersion: old.version,
          openingEntry: { id: uuidv7(), amountPaise: -1500, asOfDate: "2026-04-01" },
        };
        const result = await owner.parties.createOpeningEntry(old.id, input);
        assert.deepEqual(await owner.parties.createOpeningEntry(old.id, input), result);
        assert.equal((await owner.parties.balance(old.id)).payablePaise, 1500);
        await assert.rejects(
          owner.parties.createOpeningEntry(old.id, {
            ...input,
            mutationId: uuidv7(),
            baseVersion: result.party.version,
          }),
          status(409),
        );
        await assert.rejects(outsider.parties.balance(p.id), status(404));
      },
    );
    await t.test(
      "party list balances are opt-in, tenant-scoped and consistent with the ledger",
      async () => {
        const prefix = "List balance fixture";
        const create = (name: string, amountPaise?: number, asOfDate = "2026-04-01") =>
          owner.parties
            .create({
              id: uuidv7(),
              mutationId: uuidv7(),
              name: `${prefix} ${name}`,
              stateCode: 29,
              ...(amountPaise === undefined
                ? {}
                : { openingEntry: { id: uuidv7(), amountPaise, asOfDate } }),
            })
            .then(({ party }) => party);

        const receivable = await create("A", 1000);
        const payable = await create("B", -1500);
        const future = await create("C", 2000, "9999-12-31");
        const empty = await create("D");
        await owner.transactions.create(invoiceInput(receivable.id));
        await owner.parties.archive(empty.id, { mutationId: uuidv7(), baseVersion: empty.version });

        const query = { search: prefix, includeBalance: "true", perPage: 2 } as const;
        const first = await owner.parties.list(query);
        assert.equal(first.totalCount, 3);
        assert.deepEqual(
          first.parties.map((row) => [row.id, row.balancePaise]),
          [
            [receivable.id, 12800],
            [payable.id, -1500],
          ],
        );
        for (const row of first.parties) {
          assert.equal(row.balancePaise, (await owner.parties.balance(row.id)).balancePaise);
        }
        const second = await owner.parties.list({ ...query, page: 2, includeArchived: "true" });
        assert.equal(second.totalCount, 4);
        assert.deepEqual(
          second.parties.map((row) => [row.id, row.balancePaise]),
          [
            [future.id, 0],
            [empty.id, 0],
          ],
        );
        assert.deepEqual((await owner.parties.list({ ...query, page: 3 })).parties, []);
        assert.deepEqual((await outsider.parties.list(query)).parties, []);
        const legacy = await owner.parties.list({ search: prefix });
        assert.equal(legacy.parties.length, 3);
        assert.ok(legacy.parties.every((row) => !Object.hasOwn(row, "balancePaise")));
      },
    );
    await t.test(
      "sale and purchase post stock, immutable snapshots, initial split settlement and opening balance atomically",
      async () => {
        const p = await contact(1000);
        const input = invoiceInput(p.id, {
          payments: [
            { amountPaise: 1000, mode: "cash" },
            { amountPaise: 2000, mode: "cash" },
          ],
        });
        const sale = await owner.transactions.create(input);
        assert.equal(sale.transaction.totals.totalPaise, 11800);
        assert.equal(sale.remainingPaise, 8800);
        assert.equal(sale.status, "partial");
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 9800);
        const counts = await snapshotCounts();
        assert.deepEqual(await owner.transactions.create(input), sale);
        assert.deepEqual(await snapshotCounts(), counts);
        await assert.rejects(owner.transactions.create({ ...input, note: "changed" }), status(409));
        await owner.transactions.create(invoiceInput(p.id, { kind: "purchase" }));
        assert.equal((await owner.parties.balance(p.id)).balancePaise, -2000);
        await withTenant(a, (tx) =>
          tx.update(items).set({ name: "Renamed later" }).where(eq(items.id, itemId)),
        );
        assert.equal(
          (await owner.transactions.get(sale.transaction.id)).transaction.lines[0]!.nameSnapshot,
          "Original item",
        );
        const stock = await withTenant(a, (tx) =>
          tx.select().from(stockMovements).where(eq(stockMovements.refId, sale.transaction.id)),
        );
        assert.equal(stock[0]!.qtyMilli, -1000);
        await assert.rejects(outsider.transactions.get(sale.transaction.id), status(404));
      },
    );
    await t.test(
      "payment advances allocate once without changing balances a second time and cancellation reopens invoices",
      async () => {
        const p = await contact();
        const sale = await owner.transactions.create(invoiceInput(p.id));
        const payment = await owner.transactions.createPayment(
          paymentInput(p.id, 15000, {
            allocations: [{ transactionId: sale.transaction.id, amountPaise: 11800 }],
          }),
        );
        assert.equal(payment.unallocatedPaise, 3200);
        assert.equal((await owner.transactions.get(sale.transaction.id)).status, "paid");
        assert.equal((await owner.parties.balance(p.id)).balancePaise, -3200);
        const second = await owner.transactions.create(invoiceInput(p.id));
        const allocation = {
          mutationId: uuidv7(),
          date: "2026-05-03",
          allocations: [{ transactionId: second.transaction.id, amountPaise: 3200 }],
        };
        const result = await owner.transactions.allocatePayment(payment.transaction.id, allocation);
        assert.equal(result.unallocatedPaise, 0);
        assert.deepEqual(
          await owner.transactions.allocatePayment(payment.transaction.id, allocation),
          result,
        );
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 8600);
        await assert.rejects(cancel(sale.transaction.id), status(409));
        await cancel(payment.transaction.id);
        assert.equal((await owner.transactions.get(sale.transaction.id)).remainingPaise, 11800);
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 23600);
        await cancel(sale.transaction.id);
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 11800);
        await assert.rejects(cancel(sale.transaction.id), status(409));
      },
    );
    await t.test(
      "Payment Out settles purchases and decreases payable independently of customer classification",
      async () => {
        const p = await contact();
        const purchase = await owner.transactions.create(invoiceInput(p.id, { kind: "purchase" }));
        await owner.transactions.createPayment(
          paymentInput(p.id, 1800, {
            kind: "payment-out",
            allocations: [{ transactionId: purchase.transaction.id, amountPaise: 1800 }],
          }),
        );
        assert.equal((await owner.parties.balance(p.id)).payablePaise, 10000);
        assert.equal((await owner.transactions.get(purchase.transaction.id)).remainingPaise, 10000);
      },
    );
    await t.test(
      "partial returns and cancelled earlier returns preserve exact original money and stock quantities",
      async () => {
        const p = await contact();
        const source = await owner.transactions.create(
          invoiceInput(p.id, {
            roundOff: true,
            lines: [{ id: uuidv7(), itemId, qtyMilli: 3000, ratePaise: 101, gstRateBp: 1800 }],
          }),
        );
        const returnInput = (qtyMilli: number) => ({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: source.transaction.id,
          number: number(),
          date: "2026-05-03",
          lines: [{ id: uuidv7(), sourceLineId: source.transaction.lines[0]!.id, qtyMilli }],
        });
        const first = await owner.transactions.createReturn(returnInput(1000));
        const second = await owner.transactions.createReturn(returnInput(1000));
        await cancel(first.transaction.id);
        const third = await owner.transactions.createReturn(returnInput(2000));
        assert.equal(
          second.transaction.totals.totalPaise + third.transaction.totals.totalPaise,
          source.transaction.totals.totalPaise,
        );
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 0);
        await assert.rejects(owner.transactions.createReturn(returnInput(1)), status(400));
        await assert.rejects(cancel(source.transaction.id), status(409));
      },
    );
    await t.test(
      "purchase returns and fully paid sale returns create the correct signed credits",
      async () => {
        const p = await contact();
        const source = await owner.transactions.create(invoiceInput(p.id, { kind: "purchase" }));
        const returned = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: source.transaction.id,
          number: number(),
          date: "2026-05-04",
          lines: [{ id: uuidv7(), sourceLineId: source.transaction.lines[0]!.id, qtyMilli: 1000 }],
        });
        assert.equal(returned.transaction.kind, "purchase-return");
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 0);
        const paid = await owner.transactions.create(
          invoiceInput(p.id, { payments: [{ mode: "cash", amountPaise: 11800 }] }),
        );
        await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: paid.transaction.id,
          number: number(),
          date: "2026-05-04",
          lines: [{ id: uuidv7(), sourceLineId: paid.transaction.lines[0]!.id, qtyMilli: 1000 }],
        });
        assert.equal((await owner.parties.balance(p.id)).payablePaise, 11800);
      },
    );
    await t.test(
      "failed posting rolls back all effects and concurrent allocations cannot overspend",
      async () => {
        const p = await contact();
        const source = await owner.transactions.create(invoiceInput(p.id));
        const before = await snapshotCounts();
        await assert.rejects(
          owner.transactions.createPayment(
            paymentInput(p.id, 500, {
              allocations: [{ transactionId: source.transaction.id, amountPaise: 501 }],
            }),
          ),
          status(409),
        );
        assert.deepEqual(await snapshotCounts(), before);
        await assert.rejects(
          owner.transactions.create(
            invoiceInput(p.id, { payments: [{ amountPaise: 11801, mode: "cash" }] }),
          ),
          status(400),
        );
        assert.deepEqual(await snapshotCounts(), before);
        const payment = await owner.transactions.createPayment(paymentInput(p.id, 500));
        const results = await Promise.allSettled(
          [1, 2].map(() =>
            owner.transactions.allocatePayment(payment.transaction.id, {
              mutationId: uuidv7(),
              date: "2026-05-03",
              allocations: [{ transactionId: source.transaction.id, amountPaise: 500 }],
            }),
          ),
        );
        assert.equal(results.filter((row) => row.status === "fulfilled").length, 1);
        const allocationRows = await withTenant(a, (tx) =>
          tx
            .select()
            .from(paymentAllocations)
            .where(eq(paymentAllocations.paymentId, payment.transaction.id)),
        );
        assert.equal(allocationRows.length, 1);
        const history = await owner.transactions.list({ partyId: p.id, perPage: 1 });
        assert.equal(history.totalCount, 2);
        assert.equal(history.transactions.length, 1);
        assert.equal((await outsider.transactions.list()).totalCount, 0);
      },
    );
    await t.test(
      "running balances include prior dates and survive pagination and reversals",
      async () => {
        const p = await contact(1000);
        const sale = await owner.transactions.create(invoiceInput(p.id));
        await owner.transactions.createPayment(paymentInput(p.id, 2000));
        const ledger = await owner.parties.ledger(p.id, {
          startDate: "2026-05-01",
          endDate: "2026-05-02",
          perPage: 1,
        });
        assert.equal(ledger.openingBalancePaise, 1000);
        assert.equal(ledger.closingBalancePaise, 10800);
        assert.equal(ledger.totalCount, 2);
        assert.equal(ledger.entries[0]!.runningBalancePaise, 12800);
        const next = await owner.parties.ledger(p.id, {
          startDate: "2026-05-01",
          endDate: "2026-05-02",
          perPage: 1,
          page: 2,
        });
        assert.equal(next.entries[0]!.runningBalancePaise, 10800);
        await cancel(sale.transaction.id);
        assert.equal(
          (await owner.parties.balance(p.id, { asOfDate: "2026-05-09" })).balancePaise,
          10800,
        );
        assert.equal(
          (await owner.parties.balance(p.id, { asOfDate: "2026-05-10" })).balancePaise,
          -1000,
        );
        const empty = await owner.parties.ledger(p.id, {
          startDate: "2026-06-01",
          endDate: "2026-06-02",
        });
        assert.equal(empty.totalCount, 0);
        assert.equal(empty.openingBalancePaise, -1000);
        assert.equal(empty.closingBalancePaise, -1000);
      },
    );
    await t.test(
      "owner enforcement, device series, bank selection and overflow reject invalid writes",
      async () => {
        const p = await contact();
        const before = await snapshotCounts();
        await assert.rejects(
          owner.transactions.create(invoiceInput(p.id, { number: "INV/WRONG/2627/0001" })),
          status(400),
        );
        await assert.rejects(
          owner.transactions.create(
            invoiceInput(p.id, {
              payments: [{ amountPaise: 100, mode: "bank", bankAccountId: uuidv7() }],
            }),
          ),
          status(400),
        );
        await assert.rejects(
          owner.transactions.create(
            invoiceInput(p.id, {
              lines: [1, 2].map(() => ({
                id: uuidv7(),
                itemId,
                qtyMilli: 1000,
                ratePaise: 4503599627370496,
                gstRateBp: 0,
              })),
            }),
          ),
          status(400),
        );
        assert.deepEqual(await snapshotCounts(), before);
        await pool.query(
          "update memberships set role='staff' where business_id=$1 and user_id=$2",
          [a, account.userId],
        );
        try {
          assert.equal((await owner.transactions.list({ partyId: p.id })).totalCount, 0);
          await assert.rejects(owner.transactions.create(invoiceInput(p.id)), status(403));
          await assert.rejects(
            owner.parties.createOpeningEntry(p.id, {
              mutationId: uuidv7(),
              baseVersion: p.version,
              openingEntry: { id: uuidv7(), amountPaise: 10, asOfDate: "2026-04-01" },
            }),
            status(403),
          );
        } finally {
          await pool.query(
            "update memberships set role='owner' where business_id=$1 and user_id=$2",
            [a, account.userId],
          );
        }
      },
    );
    await t.test(
      "outstanding uses effective dates for payments, later allocations, returns and cancellation",
      async () => {
        const p = await contact(700);
        const sale = await owner.transactions.create(invoiceInput(p.id));
        const payment = await owner.transactions.createPayment(paymentInput(p.id, 5000));
        await owner.transactions.allocatePayment(payment.transaction.id, {
          mutationId: uuidv7(),
          date: "2026-05-05",
          allocations: [{ transactionId: sale.transaction.id, amountPaise: 4000 }],
        });
        const report = (asOfDate: string) => owner.reports.outstanding({ partyId: p.id, asOfDate });
        const before = await report("2026-05-04");
        assert.equal(before.summary.totalOutstandingPaise, 11800);
        assert.equal(before.summary.unallocatedPaymentPaise, 5000);
        const allocated = await report("2026-05-05");
        assert.equal(allocated.summary.totalOutstandingPaise, 7800);
        assert.equal(allocated.summary.unallocatedPaymentPaise, 1000);
        const returned = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: sale.transaction.id,
          number: number(),
          date: "2026-05-06",
          lines: [{ id: uuidv7(), sourceLineId: sale.transaction.lines[0]!.id, qtyMilli: 500 }],
        });
        assert.equal((await report("2026-05-06")).summary.totalOutstandingPaise, 1900);
        await cancel(payment.transaction.id);
        assert.equal((await report("2026-05-09")).summary.totalOutstandingPaise, 1900);
        assert.equal((await report("2026-05-10")).summary.totalOutstandingPaise, 5900);
        await cancel(returned.transaction.id);
        assert.equal((await report("2026-05-10")).summary.totalOutstandingPaise, 11800);
        const beforeCancellation = await report("2026-05-04");
        assert.equal(beforeCancellation.summary.totalOutstandingPaise, 11800);
        assert.equal(beforeCancellation.scope, "posted-invoices");
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 12500);
        await assert.rejects(outsider.reports.outstanding({ partyId: p.id }), status(404));
        await assert.rejects(client().reports.ageing(), status(401));
      },
    );
    await t.test("party summary reconciles with every ledger and overdue report across dated settlement and reversals", async () => {
      const p=await contact(700);
      const sale=await owner.transactions.create(invoiceInput(p.id,{dueDate:"2026-05-02"}));
      const purchase=await owner.transactions.create(invoiceInput(p.id,{kind:"purchase",dueDate:"2026-05-04"}));
      const payment=await owner.transactions.createPayment(paymentInput(p.id,5000));
      await owner.transactions.allocatePayment(payment.transaction.id,{mutationId:uuidv7(),date:"2026-05-05",allocations:[{transactionId:sale.transaction.id,amountPaise:4000}]});
      await owner.transactions.createReturn({id:uuidv7(),mutationId:uuidv7(),number:number(),date:"2026-05-06",sourceId:sale.transaction.id,lines:[{id:uuidv7(),sourceLineId:sale.transaction.lines[0]!.id,qtyMilli:500}]});
      await cancel(payment.transaction.id);
      await cancel(purchase.transaction.id);
      for(const asOfDate of ["2026-04-30","2026-05-02","2026-05-03","2026-05-05","2026-05-06","2026-05-09","2026-05-10"]) {
        const summary=await owner.parties.summary({asOfDate});
        let collect=0,pay=0,receivable=0,payable=0;
        for(let page=1;;page++) {
          const result=await owner.parties.list({asOfDate,page,perPage:7,includeBalance:"true"});
          for(const party of result.parties) {
            const ledger=await owner.parties.balance(party.id,{asOfDate});
            assert.equal(party.balancePaise,ledger.balancePaise);
            collect+=Math.max(0,ledger.balancePaise); pay+=Math.max(0,-ledger.balancePaise);
            receivable+=(await owner.reports.outstanding({partyId:party.id,asOfDate})).summary.overduePaise;
            payable+=(await owner.reports.outstanding({partyId:party.id,asOfDate,direction:"payable"})).summary.overduePaise;
          }
          if(page*result.perPage>=result.totalCount) break;
        }
        assert.equal(summary.toCollectPaise,collect); assert.equal(summary.toPayPaise,pay);
        assert.equal(summary.overdueReceivablePaise,receivable); assert.equal(summary.overduePayablePaise,payable);
        assert.equal(summary.overdueReceivablePaise,(await owner.reports.outstanding({asOfDate})).summary.overduePaise);
        assert.equal(summary.overduePayablePaise,(await owner.reports.outstanding({asOfDate,direction:"payable"})).summary.overduePaise);
      }
    });
    await t.test(
      "backdated allocations cannot overlap an already cancelled historical settlement",
      async () => {
        const p = await contact();
        const sale = await owner.transactions.create(invoiceInput(p.id));
        const old = await owner.transactions.createPayment(
          paymentInput(p.id, 11800, {
            allocations: [{ transactionId: sale.transaction.id, amountPaise: 11800 }],
          }),
        );
        await cancel(old.transaction.id);
        const late = await owner.transactions.createPayment(
          paymentInput(p.id, 11800, { date: "2026-05-11" }),
        );
        const before = await snapshotCounts();
        await assert.rejects(
          owner.transactions.allocatePayment(late.transaction.id, {
            mutationId: uuidv7(),
            date: "2026-05-05",
            allocations: [{ transactionId: sale.transaction.id, amountPaise: 11800 }],
          }),
          status(400),
        );
        assert.deepEqual(await snapshotCounts(), before);
        const another = await owner.transactions.createPayment(paymentInput(p.id, 11800));
        await assert.rejects(
          owner.transactions.allocatePayment(another.transaction.id, {
            mutationId: uuidv7(),
            date: "2026-05-05",
            allocations: [{ transactionId: sale.transaction.id, amountPaise: 11800 }],
          }),
          status(409),
        );
        await owner.transactions.allocatePayment(another.transaction.id, {
          mutationId: uuidv7(),
          date: "2026-05-11",
          allocations: [{ transactionId: sale.transaction.id, amountPaise: 11800 }],
        });
        assert.equal(
          (await owner.reports.outstanding({ partyId: p.id, asOfDate: "2026-05-10" })).summary
            .totalOutstandingPaise,
          11800,
        );
        assert.equal(
          (await owner.reports.outstanding({ partyId: p.id, asOfDate: "2026-05-11" })).summary
            .totalOutstandingPaise,
          0,
        );
      },
    );
    await t.test(
      "ageing buckets cover all due-date boundaries and totals remain global across pages",
      async () => {
        const p = await contact();
        const dates = [
          null,
          "2026-06-02",
          "2026-06-01",
          "2026-05-31",
          "2026-05-17",
          "2026-05-16",
          "2026-05-02",
          "2026-05-01",
        ];
        for (const dueDate of dates)
          await owner.transactions.create(
            invoiceInput(p.id, {
              dueDate,
              lines: [{ id: uuidv7(), itemId, qtyMilli: 1000, ratePaise: 100, gstRateBp: 0 }],
            }),
          );
        const report = await owner.reports.ageing({ partyId: p.id, asOfDate: "2026-06-01" });
        assert.equal(report.summary.totalOutstandingPaise, 800);
        assert.equal(report.summary.overduePaise, 500);
        assert.deepEqual(report.summary.buckets, {
          undated: 100,
          upcoming: 100,
          "due-today": 100,
          "overdue-1-15": 200,
          "overdue-16-30": 200,
          "overdue-31-plus": 100,
        });
        assert.deepEqual(report.parties[0]!.buckets, report.summary.buckets);
        const paged = await owner.reports.outstanding({
          partyId: p.id,
          asOfDate: "2026-06-01",
          perPage: 1,
          page: 2,
        });
        assert.equal(paged.totalCount, 8);
        assert.equal(paged.invoices.length, 1);
        assert.equal(paged.summary.totalOutstandingPaise, 800);
        const purchase = await owner.transactions.create(invoiceInput(p.id, { kind: "purchase" }));
        await owner.transactions.createPayment(
          paymentInput(p.id, 1800, {
            kind: "payment-out",
            allocations: [{ transactionId: purchase.transaction.id, amountPaise: 1800 }],
          }),
        );
        const payable = await owner.reports.outstanding({
          partyId: p.id,
          direction: "payable",
          asOfDate: "2026-06-01",
        });
        assert.equal(payable.summary.totalOutstandingPaise, 10000);
        assert.equal(
          (await owner.reports.outstanding({ partyId: p.id, asOfDate: "2026-04-30" })).totalCount,
          0,
        );
        const category = (
          await owner.parties.categories.create({
            id: uuidv7(),
            mutationId: uuidv7(),
            name: uuidv7(),
          })
        ).definition;
        await owner.parties.patch(p.id, {
          mutationId: uuidv7(),
          baseVersion: p.version,
          changes: { categoryId: category.id },
        });
        assert.equal(
          (await owner.reports.ageing({ categoryId: category.id, asOfDate: "2026-06-01" })).summary
            .invoiceCount,
          8,
        );
        assert.equal((await outsider.reports.ageing()).totalCount, 0);
        const spec = (await fetch(baseUrl + "/openapi.json").then((r) => r.json())) as {
          paths: Record<string, Record<string, unknown>>;
        };
        assert.ok(spec.paths["/reports/outstanding"]?.get);
        assert.ok(spec.paths["/reports/ageing"]?.get);
      },
    );
    await t.test(
      "credit limits reject additional unpaid exposure atomically and serialize concurrent sales",
      async () => {
        const p = await contact();
        await owner.parties.patch(p.id, {
          mutationId: uuidv7(),
          baseVersion: p.version,
          changes: { creditLimitPaise: 1000 },
        });
        const input = invoiceInput(p.id, {
          lines: [{ id: uuidv7(), itemId, qtyMilli: 1000, ratePaise: 1000, gstRateBp: 0 }],
        });
        const first = await owner.transactions.create(input);
        assert.deepEqual(await owner.transactions.create(input), first);
        const before = await snapshotCounts();
        await assert.rejects(
          owner.transactions.create(
            invoiceInput(p.id, {
              lines: [{ id: uuidv7(), itemId, qtyMilli: 1000, ratePaise: 1, gstRateBp: 0 }],
            }),
          ),
          (error) => error instanceof ApiError && error.code === "credit_limit_exceeded",
        );
        assert.deepEqual(await snapshotCounts(), before);
        await owner.transactions.create(
          invoiceInput(p.id, { payments: [{ amountPaise: 11800, mode: "cash" }] }),
        );
        const concurrent = await contact();
        await owner.parties.patch(concurrent.id, {
          mutationId: uuidv7(),
          baseVersion: concurrent.version,
          changes: { creditLimitPaise: 1000 },
        });
        const results = await Promise.allSettled(
          [1, 2].map(() =>
            owner.transactions.create(
              invoiceInput(concurrent.id, {
                lines: [{ id: uuidv7(), itemId, qtyMilli: 1000, ratePaise: 600, gstRateBp: 0 }],
              }),
            ),
          ),
        );
        assert.equal(results.filter((row) => row.status === "fulfilled").length, 1);
        assert.equal((await owner.parties.balance(concurrent.id)).balancePaise, 600);
        const zero = await contact(-500);
        await owner.parties.patch(zero.id, {
          mutationId: uuidv7(),
          baseVersion: zero.version,
          changes: { creditLimitPaise: 0 },
        });
        await owner.transactions.create(
          invoiceInput(zero.id, {
            lines: [{ id: uuidv7(), itemId, qtyMilli: 1000, ratePaise: 500, gstRateBp: 0 }],
          }),
        );
        assert.equal((await owner.parties.balance(zero.id)).balancePaise, 0);
        await assert.rejects(owner.transactions.create(invoiceInput(zero.id)), status(409));
      },
    );
    await t.test(
      "database policies forbid editing source facts and tenantless reads reveal no transactions",
      async () => {
        assert.equal(
          (await pool.query("select count(*)::int n from posted_transactions")).rows[0].n,
          0,
        );
        const policies = await pool.query(
          "select relname, relrowsecurity, relforcerowsecurity from pg_class where relnamespace='public'::regnamespace and relname=any($1::text[])",
          [["posted_transactions", "transaction_cancellations", "payment_allocations"]],
        );
        assert.equal(policies.rows.length, 3);
        assert.ok(policies.rows.every((row) => row.relrowsecurity && row.relforcerowsecurity));
        assert.equal(
          (await pool.query("select count(*)::int n from payment_allocations")).rows[0].n,
          0,
        );
        assert.equal(
          (await pool.query("select count(*)::int n from transaction_cancellations")).rows[0].n,
          0,
        );
        const p = await contact();
        const source = await owner.transactions.create(invoiceInput(p.id));
        await assert.rejects(
          withTenant(a, (tx) =>
            tx
              .update(postedTransactions)
              .set({ number: "changed" })
              .where(
                and(
                  eq(postedTransactions.businessId, a),
                  eq(postedTransactions.id, source.transaction.id),
                ),
              ),
          ),
        );
        await assert.rejects(
          withTenant(b, (tx) =>
            tx.insert(postedTransactions).values({
              id: uuidv7(),
              businessId: b,
              partyId: p.id,
              kind: "sale",
              number: "cross-tenant",
              date: "2026-05-01",
              document: source.transaction,
            }),
          ),
        );
        const entries = await withTenant(a, (tx) =>
          tx.select().from(ledgerEntries).where(eq(ledgerEntries.refId, source.transaction.id)),
        );
        assert.equal(entries.length, 1);
      },
    );
    await t.test(
      "item price CRUD is versioned, replay-safe, tenant-isolated and atomically synced",
      async () => {
        const item = (await owner.items.create({ id: uuidv7(), name: "Price book item" })).item;
        const p = await contact(),
          second = await contact(),
          third = await contact();
        const foreign = (
          await outsider.parties.create({
            id: uuidv7(),
            mutationId: uuidv7(),
            name: "Other shop price party",
          })
        ).party;
        const before = await snapshotCounts();
        assert.equal((await owner.items.pricing(item.id)).pricing.version, 0);
        assert.deepEqual(await snapshotCounts(), before);
        const wholesale = {
          mutationId: uuidv7(),
          baseVersion: 0,
          wholesale: { minQtyMilli: 3000, pricePaise: 1600, priceIncludesTax: true },
        };
        const saved = await owner.items.patchPricing(item.id, wholesale);
        assert.equal(saved.pricing.version, 1);
        assert.deepEqual(await owner.items.patchPricing(item.id, wholesale), saved);
        await assert.rejects(
          owner.items.patchPricing(item.id, {
            ...wholesale,
            wholesale: { ...wholesale.wholesale, pricePaise: 1700 },
          }),
          status(409),
        );
        await assert.rejects(
          owner.items.patchPricing(item.id, { ...wholesale, mutationId: uuidv7() }),
          status(409),
        );
        await assert.rejects(outsider.items.pricing(item.id), status(404));
        await assert.rejects(client().items.pricing(item.id), status(401));
        await assert.rejects(
          owner.items.putPartyPrice(item.id, foreign.id, {
            mutationId: uuidv7(),
            baseVersion: 1,
            pricePaise: 1000,
            priceIncludesTax: false,
          }),
          status(404),
        );
        assert.deepEqual(await owner.items.pricing(item.id), saved);
        const put = {
          mutationId: uuidv7(),
          baseVersion: 1,
          pricePaise: 1200,
          priceIncludesTax: false,
        };
        const priced = await owner.items.putPartyPrice(item.id, p.id, put);
        assert.equal(priced.pricing.version, 2);
        assert.deepEqual(await owner.items.putPartyPrice(item.id, p.id, put), priced);
        await assert.rejects(owner.items.putPartyPrice(item.id, second.id, put), status(409));
        const zero = await owner.items.putPartyPrice(item.id, p.id, {
          mutationId: uuidv7(),
          baseVersion: 2,
          pricePaise: 0,
          priceIncludesTax: true,
        });
        assert.equal(zero.pricing.partyPrices[0]!.pricePaise, 0);
        const concurrent = await Promise.allSettled(
          [second, third].map((party) =>
            owner.items.putPartyPrice(item.id, party.id, {
              mutationId: uuidv7(),
              baseVersion: 3,
              pricePaise: 900,
              priceIncludesTax: false,
            }),
          ),
        );
        assert.equal(concurrent.filter((result) => result.status === "fulfilled").length, 1);
        const rejected = concurrent.find(
          (result) => result.status === "rejected",
        ) as PromiseRejectedResult;
        assert.ok(status(409)(rejected.reason));
        const removal = { mutationId: uuidv7(), baseVersion: 4 };
        const removed = await owner.items.deletePartyPrice(item.id, p.id, removal);
        assert.equal(removed.pricing.version, 5);
        assert.deepEqual(await owner.items.deletePartyPrice(item.id, p.id, removal), removed);
        assert.equal(
          removed.pricing.partyPrices.some((row) => row.partyId === p.id),
          false,
        );
        const cleared = await owner.items.patchPricing(item.id, {
          mutationId: uuidv7(),
          baseVersion: 5,
          wholesale: null,
        });
        assert.equal(cleared.pricing.wholesale, null);
        assert.equal(cleared.pricing.version, 6);
        const { itemPricing } = await import("../../db/schema/item-pricing.ts");
        const { syncLog } = await import("../../db/schema/sync.ts");
        assert.equal((await withTenant(b, (tx) => tx.select().from(itemPricing))).length, 0);
        assert.equal((await pool.query("select * from item_pricing")).rowCount, 0);
        const policy = await pool.query(
          "select relrowsecurity, relforcerowsecurity from pg_class where relname = 'item_pricing'",
        );
        assert.equal(policy.rows[0].relrowsecurity, true);
        assert.equal(policy.rows[0].relforcerowsecurity, true);
        const events = await withTenant(a, (tx) =>
          tx
            .select()
            .from(syncLog)
            .where(and(eq(syncLog.entity, "item-pricing"), eq(syncLog.entityId, item.id)))
            .orderBy(syncLog.seq),
        );
        assert.equal(events.length, 6);
        assert.deepEqual(events.at(-1)!.payload, cleared.pricing);
        const otherItem = (await owner.items.create({ id: uuidv7(), name: "Price FK boundary" }))
          .item;
        await assert.rejects(
          withTenant(b, (tx) =>
            tx.insert(itemPricing).values({
              itemId: otherItem.id,
              businessId: b,
              version: 1,
              values: { wholesale: null, partyPrices: [] },
              updatedByUserId: account.userId,
            }),
          ),
        );
        const spec = (await fetch(baseUrl + "/openapi.json").then((r) => r.json())) as {
          paths: Record<string, Record<string, unknown>>;
        };
        for (const method of ["get", "patch"])
          assert.ok(spec.paths["/items/{id}/pricing"]![method]);
        for (const method of ["put", "delete"])
          assert.ok(spec.paths["/items/{id}/pricing/parties/{partyId}"]![method]);
      },
    );
    await t.test(
      "batch price books reject unsupported additions but allow clearing dormant prices",
      async () => {
        const p = await contact();
        const item = (await owner.items.create({ id: uuidv7(), name: "Dormant pricing cleanup" }))
          .item;
        await owner.items.patchPricing(item.id, {
          mutationId: uuidv7(),
          baseVersion: 0,
          wholesale: { pricePaise: 100, priceIncludesTax: true, minQtyMilli: 1000 },
        });
        await owner.items.putPartyPrice(item.id, p.id, {
          mutationId: uuidv7(),
          baseVersion: 1,
          pricePaise: 50,
          priceIncludesTax: false,
        });
        await owner.items.update(item.id, {
          baseVersion: item.version,
          tracking: { mode: "batch", batches: [] },
        });
        await assert.rejects(
          owner.items.patchPricing(item.id, {
            mutationId: uuidv7(),
            baseVersion: 2,
            wholesale: { pricePaise: 200, priceIncludesTax: true, minQtyMilli: 1000 },
          }),
          status(409),
        );
        const removed = await owner.items.deletePartyPrice(item.id, p.id, {
          mutationId: uuidv7(),
          baseVersion: 2,
        });
        assert.equal(removed.pricing.partyPrices.length, 0);
        const cleared = await owner.items.patchPricing(item.id, {
          mutationId: uuidv7(),
          baseVersion: 3,
          wholesale: null,
        });
        assert.equal(cleared.pricing.wholesale, null);
      },
    );
    await t.test(
      "pricing sync failure rolls back the price book and replay reservation",
      async () => {
        const item = (await owner.items.create({ id: uuidv7(), name: "Atomic price rollback" }))
          .item;
        const { syncCounters } = await import("../../db/schema/sync.ts");
        const counter = await withTenant(a, async (tx) => {
          const [row] = await tx.select().from(syncCounters).where(eq(syncCounters.businessId, a));
          await tx.delete(syncCounters).where(eq(syncCounters.businessId, a));
          return row!;
        });
        const request = {
          mutationId: uuidv7(),
          baseVersion: 0,
          wholesale: { minQtyMilli: 1000, pricePaise: 100, priceIncludesTax: false },
        };
        try {
          await assert.rejects(owner.items.patchPricing(item.id, request), status(500));
        } finally {
          await withTenant(a, (tx) => tx.insert(syncCounters).values(counter));
        }
        assert.equal((await owner.items.pricing(item.id)).pricing.version, 0);
        const result = await owner.items.patchPricing(item.id, request);
        assert.equal(result.pricing.version, 1);
        assert.deepEqual(await owner.items.patchPricing(item.id, request), result);
      },
    );
    await t.test(
      "enabled wholesale and party prices reach previews, posted invoices and immutable returns",
      async () => {
        const p = await contact();
        const item = (
          await owner.items.create({
            id: uuidv7(),
            name: "Automatic price selection",
            salePricePaise: 2000,
            priceIsInclusive: true,
            salesDiscount: { kind: "percent", basisPoints: 1000 },
            alternativeUnit: { unit: "UNT", primaryQtyMilli: 500 },
          })
        ).item;
        await owner.inventory.openingStock({
          mutationId: uuidv7(),
          itemId: item.id,
          godownId: "main",
          date: "2026-05-01",
          qtyMilli: 20000,
        });
        await owner.items.patchPricing(item.id, {
          mutationId: uuidv7(),
          baseVersion: 0,
          wholesale: { minQtyMilli: 3000, pricePaise: 1600, priceIncludesTax: true },
        });
        const initialSettings = (await owner.itemSettings.current()).itemSettings;
        const flags = {
          wholesalePriceEnabled: initialSettings.values.wholesalePriceEnabled,
          partyWisePriceEnabled: initialSettings.values.partyWisePriceEnabled,
        };
        await owner.itemSettings.patch({
          mutationId: uuidv7(),
          baseVersion: initialSettings.version,
          changes: { wholesalePriceEnabled: false, partyWisePriceEnabled: false },
        });
        const draft = (qtyMilli: number, sellingUnit = "PCS") =>
          owner.transactions.preview({
            id: uuidv7(),
            partyId: p.id,
            kind: "sale",
            date: "2026-05-01",
            lines: [{ id: uuidv7(), itemId: item.id, qtyMilli, sellingUnit }],
          });
        assert.equal((await draft(3000)).input.lines[0]!.ratePaise, 2000);
        let settings = (await owner.itemSettings.current()).itemSettings;
        await owner.itemSettings.patch({
          mutationId: uuidv7(),
          baseVersion: settings.version,
          changes: { wholesalePriceEnabled: true, partyWisePriceEnabled: true },
        });
        const below = await draft(2999),
          equal = await draft(3000),
          secondaryBelow = await draft(3000, "UNT"),
          secondaryEqual = await draft(6000, "UNT");
        assert.equal(below.input.lines[0]!.ratePaise, 2000);
        assert.equal(equal.input.lines[0]!.ratePaise, 1600);
        assert.equal(equal.priceSources[0]!.source, "wholesale");
        assert.equal(secondaryBelow.input.lines[0]!.ratePaise, 1000);
        assert.equal(secondaryEqual.input.lines[0]!.ratePaise, 800);
        assert.equal(secondaryEqual.input.lines[0]!.discountPaise, 480);
        await owner.items.putPartyPrice(item.id, p.id, {
          mutationId: uuidv7(),
          baseVersion: 1,
          pricePaise: 1400,
          priceIncludesTax: false,
        });
        const selected = await draft(3000);
        assert.equal(selected.input.lines[0]!.ratePaise, 1400);
        assert.equal(selected.priceSources[0]!.source, "party");
        assert.equal(selected.input.lines[0]!.rateIsInclusive, false);
        assert.equal(selected.input.lines[0]!.discountPaise, 420);
        const override = await owner.transactions.preview({
          ...selected.input,
          lines: [{ ...selected.input.lines[0]!, ratePaise: 1000, discountPaise: 0 }],
        });
        assert.equal(override.priceSources[0]!.source, "override");
        assert.equal(override.input.lines[0]!.ratePaise, 1000);
        const source = (
          await owner.transactions.create({
            ...selected.input,
            number: number(),
            mutationId: uuidv7(),
          })
        ).transaction;
        await owner.items.putPartyPrice(item.id, p.id, {
          mutationId: uuidv7(),
          baseVersion: 2,
          pricePaise: 9900,
          priceIncludesTax: true,
        });
        assert.equal(
          (await owner.transactions.get(source.id)).transaction.lines[0]!.ratePaise,
          1400,
        );
        const returned = (
          await owner.transactions.createReturn({
            id: uuidv7(),
            mutationId: uuidv7(),
            sourceId: source.id,
            number: number(),
            date: "2026-05-02",
            lines: [{ id: uuidv7(), sourceLineId: source.lines[0]!.id, qtyMilli: 3000 }],
          })
        ).transaction;
        assert.deepEqual(returned.totals, source.totals);
        await cancel(returned.id);
        await cancel(source.id);
        settings = (await owner.itemSettings.current()).itemSettings;
        await owner.itemSettings.patch({
          mutationId: uuidv7(),
          baseVersion: settings.version,
          changes: flags,
        });
      },
    );
    await t.test(
      "invoice revisions preserve original facts, effective-date reports and stock while history stays immutable",
      async () => {
        const p = await contact();
        const item = (await owner.items.create({ id: uuidv7(), name: "Revision stock fixture" }))
          .item;
        await owner.inventory.openingStock({
          mutationId: uuidv7(),
          itemId: item.id,
          godownId: "main",
          qtyMilli: 10000,
          date: "2026-05-01",
        });
        const line = {
          id: uuidv7(),
          itemId: item.id,
          qtyMilli: 3000,
          ratePaise: 10000,
          gstRateBp: 1800,
        };
        const original = (
          await owner.transactions.create(invoiceInput(p.id, { date: "2026-05-02", lines: [line] }))
        ).transaction;
        assert.equal(original.version, 1);
        const request = {
          id: uuidv7(),
          mutationId: uuidv7(),
          baseVersion: 1,
          effectiveDate: "2026-05-04",
          reason: "Correct quantity",
          invoice: {
            supplyType: "intra" as const,
            dueDate: "2026-06-01",
            lines: [{ ...line, qtyMilli: 1000 }],
          },
        };
        const first = await owner.transactions.revise(original.id, request);
        assert.equal(first.transaction.id, original.id);
        assert.equal(first.transaction.number, original.number);
        assert.equal(first.transaction.version, 2);
        assert.equal(first.transaction.totals.totalPaise, 11800);
        assert.equal(first.transaction.createdAt, original.createdAt);
        assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, 9000);
        assert.equal(
          (await owner.parties.balance(p.id, { asOfDate: "2026-05-03" })).balancePaise,
          35400,
        );
        assert.equal(
          (await owner.parties.balance(p.id, { asOfDate: "2026-05-04" })).balancePaise,
          11800,
        );
        assert.equal(
          (await owner.reports.outstanding({ partyId: p.id, asOfDate: "2026-05-03" })).summary
            .totalOutstandingPaise,
          35400,
        );
        assert.equal(
          (await owner.reports.outstanding({ partyId: p.id, asOfDate: "2026-05-04" })).summary
            .totalOutstandingPaise,
          11800,
        );
        assert.equal(
          (await owner.transactions.list({ partyId: p.id, kind: "sale" })).summary.totalPaise,
          11800,
        );
        assert.deepEqual(await owner.transactions.get(original.id), first);
        const savedCounts = await snapshotCounts();
        assert.deepEqual(await owner.transactions.revise(original.id, request), first);
        assert.deepEqual(await snapshotCounts(), savedCounts);
        const history = await owner.transactions.history(original.id, { perPage: 1 });
        assert.equal(history.totalCount, 2);
        assert.equal(history.revisions[0]!.version, 2);
        const old = await owner.transactions.history(original.id, { page: 2, perPage: 1 });
        assert.deepEqual(old.revisions[0]!.transaction, original);
        const { invoiceRevisions } = await import("../../db/schema/invoice-revisions.ts");
        await withTenant(a, async (tx) => {
          const result = await tx.execute(
            sql`select document from posted_transactions where id=${original.id}::uuid`,
          );
          assert.deepEqual(result.rows[0]!.document, original);
          const invoice = await tx.execute(
            sql`select total_paise from invoices where id=${original.id}::uuid`,
          );
          assert.equal(Number(invoice.rows[0]!.total_paise), 35400);
        });
        for (const statement of [
          sql`update invoice_revisions set reason='erase' where id=${request.id}::uuid`,
          sql`delete from invoice_revisions where id=${request.id}::uuid`,
        ])
          await assert.rejects(
            withTenant(a, (tx) => tx.execute(statement)),
            /append.only/i,
          );
        assert.equal(
          (await pool.query("select count(*)::int n from invoice_revisions")).rows[0].n,
          0,
        );
        await assert.rejects(outsider.transactions.history(original.id), status(404));
        await assert.rejects(outsider.transactions.revise(original.id, request), status(404));
        await assert.rejects(client().transactions.history(original.id), status(401));
        await assert.rejects(
          owner.transactions.revise(original.id, {
            ...request,
            id: uuidv7(),
            mutationId: uuidv7(),
          }),
          status(409),
        );
        await assert.rejects(
          owner.transactions.revise(original.id, { ...request, reason: "Different replay" }),
          status(409),
        );
        const second = await owner.transactions.revise(original.id, {
          ...request,
          id: uuidv7(),
          mutationId: uuidv7(),
          baseVersion: 2,
          effectiveDate: "2026-05-05",
          invoice: { ...request.invoice, lines: [{ ...line, qtyMilli: 2000, ratePaise: 5000 }] },
        });
        assert.equal(second.transaction.version, 3);
        assert.equal((await owner.transactions.history(original.id)).totalCount, 3);
        assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, 8000);
        assert.equal(
          (await owner.parties.ledger(p.id, { endDate: "2026-05-05" })).closingBalancePaise,
          11800,
        );
        const returned = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: original.id,
          number: number(),
          date: "2026-05-06",
          lines: [{ id: uuidv7(), sourceLineId: line.id, qtyMilli: 1000 }],
        });
        assert.equal(returned.transaction.version, 1);
        assert.equal(returned.transaction.totals.totalPaise, 5900);
        assert.equal((await owner.transactions.get(original.id)).remainingPaise, 5900);
        await cancel(returned.transaction.id);
        await cancel(original.id);
        assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, 10000);
        assert.equal(
          (await owner.parties.balance(p.id, { asOfDate: "2026-05-10" })).balancePaise,
          0,
        );
        assert.equal(
          (await owner.reports.outstanding({ partyId: p.id, asOfDate: "2026-05-10" })).totalCount,
          0,
        );
        assert.equal((await owner.transactions.history(original.id)).revisions.length, 3);
        const spec = (await fetch(baseUrl + "/openapi.json").then((r) => r.json())) as {
          paths: Record<string, { get: unknown; post: unknown }>;
        };
        assert.ok(spec.paths["/transactions/{id}/revisions"]!.get);
        assert.ok(spec.paths["/transactions/{id}/revisions"]!.post);
      },
    );
    await t.test(
      "revision blockers preserve paid, allocated, returned, cancelled and cross-tenant invoices",
      async () => {
        const p = await contact();
        const item = (
          await owner.items.create({ id: uuidv7(), name: "Edit blocker service", type: "service" })
        ).item;
        const line = {
          id: uuidv7(),
          itemId: item.id,
          qtyMilli: 1000,
          ratePaise: 10000,
          gstRateBp: 0,
        };
        const make = async (extra: Partial<CreateTransactionInput> = {}) =>
          (
            await owner.transactions.create(
              invoiceInput(p.id, { lines: [{ ...line, id: uuidv7() }], ...extra }),
            )
          ).transaction;
        const edit = (version = 1) => ({
          id: uuidv7(),
          mutationId: uuidv7(),
          baseVersion: version,
          effectiveDate: "2026-05-09",
          reason: "Test edit",
          invoice: { supplyType: "intra" as const, lines: [line] },
        });
        const paid = await make({ payments: [{ amountPaise: 1, mode: "cash" }] });
        await assert.rejects(owner.transactions.revise(paid.id, edit()), status(409));
        const sale = await make();
        const payment = await owner.transactions.createPayment({
          ...paymentInput(p.id, 1000),
          allocations: [{ transactionId: sale.id, amountPaise: 1000 }],
        });
        await assert.rejects(owner.transactions.revise(sale.id, edit()), status(409));
        await cancel(payment.transaction.id);
        await assert.rejects(
          owner.transactions.revise(sale.id, { ...edit(), effectiveDate: "2026-05-09" }),
          status(409),
        );
        // After cancelling the allocation source, a correction on/after its reversal date is safe.
        const corrected = await owner.transactions.revise(sale.id, {
          ...edit(),
          effectiveDate: "2026-05-10",
        });
        assert.equal(corrected.transaction.version, 2);
        const returned = await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          sourceId: sale.id,
          number: number(),
          date: "2026-05-10",
          lines: [{ id: uuidv7(), sourceLineId: line.id, qtyMilli: 1000 }],
        });
        await assert.rejects(
          owner.transactions.revise(sale.id, { ...edit(2), effectiveDate: "2026-05-10" }),
          status(409),
        );
        await cancel(returned.transaction.id);
        await assert.rejects(
          owner.transactions.revise(sale.id, { ...edit(2), effectiveDate: "2026-05-10" }),
          status(409),
        );
        const cancelled = await make();
        await cancel(cancelled.id);
        await assert.rejects(
          owner.transactions.revise(cancelled.id, { ...edit(), effectiveDate: "2026-05-10" }),
          status(409),
        );
        const purchase = await make({ kind: "purchase" });
        await assert.rejects(owner.transactions.revise(purchase.id, edit()), status(400));
        const plain = await make();
        const noDevice = client(
          await signAccessToken({ sub: account.userId, biz: a, role: "owner", did: null }),
        );
        await assert.rejects(noDevice.transactions.revise(plain.id, edit()), status(400));
        await pool.query(
          "update memberships set role='staff' where business_id=$1 and user_id=$2",
          [a, account.userId],
        );
        try {
          assert.equal((await owner.transactions.history(plain.id)).totalCount, 1);
          await assert.rejects(owner.transactions.revise(plain.id, edit()), status(403));
        } finally {
          await pool.query(
            "update memberships set role='owner' where business_id=$1 and user_id=$2",
            [a, account.userId],
          );
        }
      },
    );
    await t.test(
      "invoice revision races, stock and credit failures roll back every effect",
      async () => {
        let p = await contact();
        const item = (await owner.items.create({ id: uuidv7(), name: "Atomic edit stock" })).item;
        await owner.inventory.openingStock({
          mutationId: uuidv7(),
          itemId: item.id,
          godownId: "main",
          qtyMilli: 5000,
          date: "2026-05-01",
        });
        const line = {
          id: uuidv7(),
          itemId: item.id,
          qtyMilli: 2000,
          ratePaise: 10000,
          gstRateBp: 0,
        };
        const source = (await owner.transactions.create(invoiceInput(p.id, { lines: [line] })))
          .transaction;
        p = (
          await owner.parties.patch(p.id, {
            mutationId: uuidv7(),
            baseVersion: p.version,
            changes: { creditLimitPaise: 20000 },
          })
        ).party;
        const request = {
          id: uuidv7(),
          mutationId: uuidv7(),
          baseVersion: 1,
          effectiveDate: "2026-05-03",
          reason: "Atomic test",
          invoice: { supplyType: "intra" as const, lines: [{ ...line, qtyMilli: 1000 }] },
        };
        const counts = await snapshotCounts();
        const beforeHistory = await owner.transactions.history(source.id);
        await assert.rejects(
          owner.transactions.revise(source.id, {
            ...request,
            invoice: { ...request.invoice, lines: [{ ...line, qtyMilli: 6000, ratePaise: 1 }] },
          }),
          status(409),
        );
        assert.deepEqual(await snapshotCounts(), counts);
        assert.deepEqual(await owner.transactions.history(source.id), beforeHistory);
        await assert.rejects(
          owner.transactions.revise(source.id, {
            ...request,
            invoice: { ...request.invoice, lines: [{ ...line, ratePaise: 20000 }] },
          }),
          (e) => e instanceof ApiError && e.code === "credit_limit_exceeded",
        );
        assert.deepEqual(await snapshotCounts(), counts);
        const results = await Promise.allSettled(
          [request, { ...request, id: uuidv7(), mutationId: uuidv7() }].map((r) =>
            owner.transactions.revise(source.id, r),
          ),
        );
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
        assert.equal((await owner.transactions.get(source.id)).transaction.version, 2);
        assert.equal((await owner.parties.balance(p.id)).balancePaise, 10000);
        const backdated = {
          ...request,
          id: uuidv7(),
          mutationId: uuidv7(),
          baseVersion: 2,
          effectiveDate: "2026-05-02",
        };
        await assert.rejects(owner.transactions.revise(source.id, backdated), status(409));
        await assert.rejects(
          owner.transactions.createReturn({
            id: uuidv7(),
            mutationId: uuidv7(),
            sourceId: source.id,
            number: number(),
            date: "2026-05-02",
            lines: [{ id: uuidv7(), sourceLineId: line.id, qtyMilli: 1000 }],
          }),
          status(409),
        );
        const pay = await owner.transactions.createPayment(paymentInput(p.id, 100));
        await assert.rejects(
          owner.transactions.allocatePayment(pay.transaction.id, {
            mutationId: uuidv7(),
            date: "2026-05-02",
            allocations: [{ transactionId: source.id, amountPaise: 100 }],
          }),
          status(409),
        );
      },
    );
    await t.test(
      "revisions reconcile batch warehouses, alternate units and individual serial identities",
      async () => {
        const p = await contact();
        const godown = (
          await owner.inventory.createGodown({
            mutationId: uuidv7(),
            name: "Invoice revision warehouse",
          })
        ).godown;
        const batchId = uuidv7();
        const item = (
          await owner.items.create({
            id: uuidv7(),
            name: "Revised batch",
            alternativeUnit: { unit: "BOX", primaryQtyMilli: 2000 },
            tracking: { mode: "batch", batches: [] },
          })
        ).item;
        await owner.inventory.mutateBatch({
          action: "save",
          mutationId: uuidv7(),
          itemId: item.id,
          baseVersion: item.version,
          batch: {
            id: batchId,
            number: "REV-BATCH",
            openingDate: "2026-05-01",
            openingAllocations: [
              { godownId: "main", qtyMilli: 4000 },
              { godownId: godown.id, qtyMilli: 4000 },
            ],
          },
        });
        const line = {
          id: uuidv7(),
          itemId: item.id,
          qtyMilli: 1000,
          sellingUnit: "BOX",
          ratePaise: 10000,
          gstRateBp: 0,
          stockAllocations: [{ godownId: "main", batchId, qtyMilli: 2000 }],
        };
        const sale = (await owner.transactions.create(invoiceInput(p.id, { lines: [line] })))
          .transaction;
        const revision = await owner.transactions.revise(sale.id, {
          id: uuidv7(),
          mutationId: uuidv7(),
          baseVersion: 1,
          effectiveDate: "2026-05-03",
          reason: "Move corrected batch selection",
          invoice: {
            supplyType: "intra",
            lines: [
              {
                ...line,
                qtyMilli: 2000,
                stockAllocations: [{ godownId: godown.id, batchId, qtyMilli: 4000 }],
              },
            ],
          },
        });
        assert.equal(revision.transaction.lines[0]!.stockQtyMilli, 4000);
        let balances = await owner.inventory.listBatches({ itemId: item.id });
        assert.equal(
          balances.batches[0]!.balances.find((r) => r.godownId === "main")!.qtyMilli,
          4000,
        );
        assert.equal(
          balances.batches[0]!.balances.find((r) => r.godownId === godown.id)!.qtyMilli,
          0,
        );
        await cancel(sale.id);
        balances = await owner.inventory.listBatches({ itemId: item.id });
        assert.equal(
          balances.batches[0]!.balances.find((r) => r.godownId === godown.id)!.qtyMilli,
          4000,
        );
        const serials = [
          { id: uuidv7(), number: "REV-SN-A", openingGodownId: "main" },
          { id: uuidv7(), number: "REV-SN-B", openingGodownId: "main" },
        ];
        const serialItem = (
          await owner.items.create({
            id: uuidv7(),
            name: "Revised serial",
            tracking: { mode: "serial", serials },
          })
        ).item;
        await owner.inventory.postSerialOpening({
          itemId: serialItem.id,
          serialIds: serials.map((s) => s.id),
          date: "2026-05-01",
          mutationId: uuidv7(),
        });
        const serialLine = {
          id: uuidv7(),
          itemId: serialItem.id,
          qtyMilli: 1000,
          ratePaise: 2000,
          gstRateBp: 0,
          serialSelections: [{ serialId: serials[0]!.id, godownId: "main" }],
        };
        const serialSale = (
          await owner.transactions.create(invoiceInput(p.id, { lines: [serialLine] }))
        ).transaction;
        const updated = await owner.transactions.revise(serialSale.id, {
          id: uuidv7(),
          mutationId: uuidv7(),
          baseVersion: 1,
          effectiveDate: "2026-05-03",
          reason: "Correct serial",
          invoice: {
            supplyType: "intra",
            lines: [
              { ...serialLine, serialSelections: [{ serialId: serials[1]!.id, godownId: "main" }] },
            ],
          },
        });
        assert.equal(updated.transaction.lines[0]!.serialNumbersSnapshot![0]!.number, "REV-SN-B");
        let available = await owner.inventory.listSerials({ itemId: serialItem.id });
        assert.equal(available.serials.find((s) => s.id === serials[0]!.id)!.status, "available");
        assert.equal(available.serials.find((s) => s.id === serials[1]!.id)!.status, "out");
        await cancel(serialSale.id);
        available = await owner.inventory.listSerials({ itemId: serialItem.id });
        assert.ok(available.serials.every((s) => s.status === "available"));
      },
    );
    await t.test(
      "revision sync failure rolls back snapshot, ledger, stock and replay together",
      async () => {
        const p = await contact();
        const item = (
          await owner.items.create({
            id: uuidv7(),
            name: "Revision rollback service",
            type: "service",
          })
        ).item;
        const line = {
          id: uuidv7(),
          itemId: item.id,
          qtyMilli: 1000,
          ratePaise: 1000,
          gstRateBp: 1800,
        };
        const source = (await owner.transactions.create(invoiceInput(p.id, { lines: [line] })))
          .transaction;
        const request = {
          id: uuidv7(),
          mutationId: uuidv7(),
          baseVersion: 1,
          effectiveDate: "2026-05-03",
          reason: "Atomic sync",
          invoice: { supplyType: "intra" as const, lines: [{ ...line, ratePaise: 2000 }] },
        };
        const counts = await snapshotCounts();
        const { syncCounters } = await import("../../db/schema/sync.ts");
        const counter = await withTenant(a, async (tx) => {
          const [r] = await tx.select().from(syncCounters).where(eq(syncCounters.businessId, a));
          await tx.delete(syncCounters).where(eq(syncCounters.businessId, a));
          return r!;
        });
        try {
          await assert.rejects(owner.transactions.revise(source.id, request), status(500));
        } finally {
          await withTenant(a, (tx) => tx.insert(syncCounters).values(counter));
        }
        assert.equal((await owner.transactions.history(source.id)).totalCount, 1);
        assert.deepEqual(await snapshotCounts(), counts);
        const revised = await owner.transactions.revise(source.id, request);
        assert.equal(revised.transaction.version, 2);
        assert.equal(revised.remainingPaise, 2360);
        assert.deepEqual(await owner.transactions.revise(source.id, request), revised);
      },
    );

    await t.test(
      "item writes enforce live owner membership, stale-delete protection and exact replay",
      async () => {
        const input = { id: uuidv7(), mutationId: uuidv7(), name: "Safe item write" };
        const created = await owner.items.create(input);
        assert.deepEqual(await owner.items.create(input), created);
        await assert.rejects(owner.items.create({ ...input, name: "Changed intent" }), status(409));
        const change = {
          baseVersion: created.item.version,
          mutationId: uuidv7(),
          name: "Safe updated item",
        };
        const [first, replay] = await Promise.all([
          owner.items.update(input.id, change),
          owner.items.update(input.id, change),
        ]);
        assert.deepEqual(first, replay);
        assert.equal(first.item.version, created.item.version + 1);
        await assert.rejects(
          owner.items.update(input.id, { ...change, name: "Other payload" }),
          status(409),
        );
        await assert.rejects(
          owner.items.remove(input.id, { baseVersion: created.item.version }),
          status(409),
        );
        await assert.rejects(
          outsider.items.update(input.id, {
            baseVersion: first.item.version,
            name: "Wrong tenant",
          }),
          status(404),
        );
        await assert.rejects(
          outsider.items.remove(input.id, { baseVersion: first.item.version }),
          status(404),
        );
        await assert.rejects(
          owner.items.update(input.id, {
            baseVersion: first.item.version,
            mutationId: input.mutationId,
            name: "Wrong operation",
          }),
          status(409),
        );
        const missingVersion = await fetch(baseUrl + "/items/" + input.id, {
          method: "DELETE",
          headers: { authorization: "Bearer " + token, "content-type": "application/json" },
          body: "{}",
        });
        assert.equal(missingVersion.status, 400);
        await pool.query(
          "update memberships set role='staff' where business_id=$1 and user_id=$2",
          [a, account.userId],
        );
        try {
          assert.ok((await owner.items.list()).items.some((i) => i.id === input.id));
          await assert.rejects(owner.items.create(input), status(403));
          await assert.rejects(owner.items.update(input.id, change), status(403));
          await assert.rejects(
            owner.items.remove(input.id, { baseVersion: first.item.version }),
            status(403),
          );
          const { updateItem } = await import("../items/items.service.ts");
          await assert.rejects(
            updateItem(
              { businessId: a, userId: account.userId, role: "owner", deviceId },
              input.id,
              change,
            ),
            { status: 403 },
          );
        } finally {
          await pool.query(
            "update memberships set role='owner' where business_id=$1 and user_id=$2",
            [a, account.userId],
          );
        }
        const deletion = { baseVersion: first.item.version, mutationId: uuidv7() };
        await owner.items.remove(input.id, deletion);
        await owner.items.remove(input.id, deletion);
        await assert.rejects(
          owner.items.remove(input.id, { ...deletion, baseVersion: first.item.version + 1 }),
          status(409),
        );
        assert.equal(
          (await owner.items.list()).items.some((i) => i.id === input.id),
          false,
        );
        const events = await withTenant(a, (tx) =>
          tx.execute(
            sql`select op, version from sync_log where entity='item' and entity_id=${input.id} order by seq`,
          ),
        );
        assert.deepEqual(
          events.rows.map((r) => [r.op, r.version]),
          [
            ["create", 1],
            ["update", 2],
            ["delete", 3],
          ],
        );
      },
    );
    await t.test(
      "legacy item create/update/delete retry identities remain stable and payload-bound",
      async () => {
        const input = { id: uuidv7(), name: "Legacy retry item" };
        const created = await owner.items.create(input);
        assert.deepEqual(await owner.items.create(input), created);
        const change = { baseVersion: created.item.version, name: "Legacy update" };
        const updated = await owner.items.update(input.id, change);
        assert.deepEqual(
          await owner.items.update(input.id, {
            name: change.name,
            baseVersion: change.baseVersion,
          }),
          updated,
        );
        await assert.rejects(
          owner.items.update(input.id, { ...change, name: "Different update" }),
          status(409),
        );
        await owner.items.remove(input.id, { baseVersion: updated.item.version });
        await owner.items.remove(input.id, { baseVersion: updated.item.version });
      },
    );
    await t.test(
      "item create/update/delete and replay receipts roll back when sync cannot commit",
      async () => {
        const { syncCounters } = await import("../../db/schema/sync.ts");
        async function failWrite(write: () => Promise<unknown>) {
          const before = await snapshotCounts();
          const counter = await withTenant(a, async (tx) => {
            const [row] = await tx
              .select()
              .from(syncCounters)
              .where(eq(syncCounters.businessId, a));
            await tx.delete(syncCounters).where(eq(syncCounters.businessId, a));
            return row!;
          });
          try {
            await assert.rejects(write(), status(500));
          } finally {
            await withTenant(a, (tx) => tx.insert(syncCounters).values(counter));
          }
          assert.deepEqual(await snapshotCounts(), before);
        }
        const input = { id: uuidv7(), mutationId: uuidv7(), name: "Atomic item" };
        await failWrite(() => owner.items.create(input));
        assert.equal(
          (await owner.items.list()).items.some((i) => i.id === input.id),
          false,
        );
        const created = await owner.items.create(input);
        const change = {
          mutationId: uuidv7(),
          baseVersion: created.item.version,
          name: "Atomic changed",
        };
        await failWrite(() => owner.items.update(input.id, change));
        assert.equal((await owner.items.list()).items.find((i) => i.id === input.id)?.version, 1);
        const updated = await owner.items.update(input.id, change);
        const deletion = { mutationId: uuidv7(), baseVersion: updated.item.version };
        await failWrite(() => owner.items.remove(input.id, deletion));
        assert.equal((await owner.items.list()).items.find((i) => i.id === input.id)?.version, 2);
        await owner.items.remove(input.id, deletion);
        await owner.items.remove(input.id, deletion);
      },
    );
    await t.test(
      "purchase to sale, partial payments and both returns reconcile stock and both parties",
      async () => {
        const supplier = (
          await owner.parties.create({
            id: uuidv7(),
            mutationId: uuidv7(),
            name: "Flow supplier",
            type: "supplier",
            stateCode: 29,
          })
        ).party;
        const customer = (
          await owner.parties.create({
            id: uuidv7(),
            mutationId: uuidv7(),
            name: "Flow customer",
            stateCode: 29,
          })
        ).party;
        const item = (await owner.items.create({ id: uuidv7(), name: "Flow product" })).item;
        const line = (qtyMilli: number, ratePaise: number) => ({
          id: uuidv7(),
          itemId: item.id,
          qtyMilli,
          ratePaise,
          gstRateBp: 0,
        });
        const check = async (stock: number, supplierBalance: number, customerBalance: number) => {
          assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, stock);
          assert.equal((await owner.parties.balance(supplier.id)).balancePaise, supplierBalance);
          assert.equal((await owner.parties.balance(customer.id)).balancePaise, customerBalance);
        };
        const purchaseRequest = invoiceInput(supplier.id, {
          kind: "purchase",
          lines: [line(10000, 10000)],
          payments: [{ amountPaise: 40000, mode: "cash" }],
        });
        const purchase = await owner.transactions.create(purchaseRequest);
        assert.deepEqual(await owner.transactions.create(purchaseRequest), purchase);
        await check(10000, -60000, 0);
        const sale = await owner.transactions.create(
          invoiceInput(customer.id, {
            lines: [line(3000, 15000)],
            payments: [{ amountPaise: 20000, mode: "cash" }],
          }),
        );
        await check(7000, -60000, 25000);
        const returnSupplier = {
          id: uuidv7(),
          mutationId: uuidv7(),
          number: number(),
          date: "2026-05-03",
          sourceId: purchase.transaction.id,
          lines: [
            { id: uuidv7(), sourceLineId: purchase.transaction.lines[0]!.id, qtyMilli: 2000 },
          ],
        };
        const sr = await owner.transactions.createReturn(returnSupplier);
        assert.deepEqual(await owner.transactions.createReturn(returnSupplier), sr);
        await check(5000, -40000, 25000);
        await owner.transactions.createReturn({
          id: uuidv7(),
          mutationId: uuidv7(),
          number: number(),
          date: "2026-05-03",
          sourceId: sale.transaction.id,
          lines: [{ id: uuidv7(), sourceLineId: sale.transaction.lines[0]!.id, qtyMilli: 1000 }],
        });
        await check(6000, -40000, 10000);
        await owner.transactions.createPayment(
          paymentInput(customer.id, 10000, {
            date: "2026-05-04",
            allocations: [{ transactionId: sale.transaction.id, amountPaise: 10000 }],
          }),
        );
        await owner.transactions.createPayment(
          paymentInput(supplier.id, 40000, {
            kind: "payment-out",
            date: "2026-05-04",
            allocations: [{ transactionId: purchase.transaction.id, amountPaise: 40000 }],
          }),
        );
        await check(6000, 0, 0);
        assert.equal((await owner.transactions.get(sale.transaction.id)).remainingPaise, 0);
        assert.equal((await owner.transactions.get(purchase.transaction.id)).remainingPaise, 0);
        assert.equal((await owner.parties.ledger(customer.id)).closingBalancePaise, 0);
        assert.equal((await owner.parties.ledger(supplier.id)).closingBalancePaise, 0);
        assert.equal(
          (await owner.reports.outstanding({ partyId: customer.id })).summary.totalOutstandingPaise,
          0,
        );
        assert.equal(
          (await owner.reports.outstanding({ partyId: supplier.id, direction: "payable" })).summary
            .totalOutstandingPaise,
          0,
        );
      },
    );
    await t.test(
      "HTTP availability failures return 503 without auto-retry or duplicate item effects",
      async () => {
        const input = { id: uuidv7(), mutationId: uuidv7(), name: "Connection retry item" };
        const failure = t.mock.method(pool, "connect", async () => {
          throw Object.assign(new Error("private database connection details"), {
            code: "ECONNRESET",
          });
        });
        try {
          const response = await fetch(baseUrl + "/items", {
            method: "POST",
            headers: { authorization: "Bearer " + token, "content-type": "application/json" },
            body: JSON.stringify(input),
          });
          assert.equal(response.status, 503);
          const body = errorResponseSchema.parse(await response.json());
          assert.equal(body.error.code, "database_unavailable");
          assert.match(body.error.message ?? "", /original mutationId/);
          assert.doesNotMatch(JSON.stringify(body), /private database/);
          assert.equal(
            failure.mock.callCount(),
            1,
            "The server must not automatically repeat work",
          );
        } finally {
          failure.mock.restore();
        }
        assert.equal(
          (await owner.items.list()).items.some((row) => row.id === input.id),
          false,
        );
        const created = await owner.items.create(input);
        assert.deepEqual(await owner.items.create(input), created);
        const events = await withTenant(a, (tx) =>
          tx.execute(
            sql`select count(*)::int n from sync_log where entity='item' and entity_id=${input.id}`,
          ),
        );
        assert.equal(events.rows[0]!.n, 1);
      },
    );
    await t.test(
      "zero overall stock cannot hide nonzero godown balances during deletion",
      async () => {
        const item = (await owner.items.create({ id: uuidv7(), name: "Offset location stock" }))
          .item;
        const location = (
          await owner.inventory.createGodown({
            mutationId: uuidv7(),
            name: "Delete guard " + item.id,
          })
        ).godown;
        await owner.inventory.adjustStock({
          mutationId: uuidv7(),
          itemId: item.id,
          godownId: "main",
          date: "2026-05-01",
          qtyMilli: 1000,
        });
        await owner.inventory.adjustStock({
          mutationId: uuidv7(),
          itemId: item.id,
          godownId: location.id,
          date: "2026-05-01",
          qtyMilli: -1000,
        });
        assert.equal((await owner.inventory.balances({ itemId: item.id })).totalQtyMilli, 0);
        const deletion = { mutationId: uuidv7(), baseVersion: item.version };
        await assert.rejects(owner.items.remove(item.id, deletion), status(409));
        await owner.inventory.adjustStock({
          mutationId: uuidv7(),
          itemId: item.id,
          godownId: "main",
          date: "2026-05-01",
          qtyMilli: -1000,
        });
        await owner.inventory.adjustStock({
          mutationId: uuidv7(),
          itemId: item.id,
          godownId: location.id,
          date: "2026-05-01",
          qtyMilli: 1000,
        });
        await owner.items.remove(item.id, deletion);
        await owner.items.remove(item.id, deletion);
      },
    );
    await t.test(
      "an idle PostgreSQL disconnect does not crash the API and health recovers",
      async () => {
        assert.ok(pool.listenerCount("error") >= 1, "Idle failures must have a permanent handler");
        const victim = await pool.connect();
        const controller = await pool.connect();
        try {
          const {
            rows: [{ pid }],
          } = await victim.query("select pg_backend_pid() pid");
          const disconnected = once(pool, "error", { signal: AbortSignal.timeout(5000) });
          victim.release();
          await controller.query("select pg_terminate_backend($1)", [pid]);
          await disconnected;
          assert.equal((await fetch(baseUrl + "/health")).status, 200);
          assert.equal((await owner.items.list()).items.length > 0, true);
        } finally {
          controller.release();
        }
      },
    );
  },
);
