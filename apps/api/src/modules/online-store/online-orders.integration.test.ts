import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { ApiError, createApiClient } from "@pos/api-client";
import { errorResponseSchema } from "@pos/contracts";
import { formatInvoiceNumber, financialYearTag } from "@pos/domain";
import { eq, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { createLegacyTestAccount } from "../auth/test-accounts.ts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
const day = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function apiError(status: number, code?: string) {
  return (error: unknown) =>
    error instanceof ApiError &&
    error.status === status &&
    (code === undefined || error.code === code);
}

test(
  "password checkout, stock-safe invoice conversion, settlement and order isolation",
  { skip: !databaseUrl },
  async (t) => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.JWT_SECRET ??= "integration-test-secret-at-least-32-characters";
    process.env.NODE_ENV = "test";
    process.env.AUTH_METHOD = "password";
    const { createApp } = await import("../../app.ts");
    const { closeDb, db, pool } = await import("../../db/client.ts");
    const { withTenant } = await import("../../db/tenant.ts");
    const { devices, items, stockMovements } = await import("../../db/schema/index.ts");
    const { signAccessToken } = await import("../auth/tokens.ts");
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
    const client = (accessToken: string | null = null) =>
      createApiClient({
        baseUrl,
        tokens: {
          getAccessToken: async () => accessToken,
          getRefreshToken: async () => null,
          saveTokens: async () => {},
          clearTokens: async () => {},
        },
      });
    const phone = () => `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
    const root = await createLegacyTestAccount(baseUrl, phone(), "test merchant password");
    const staff = await createLegacyTestAccount(baseUrl, phone(), "test staff password");
    const businessId = uuidv7();
    const otherId = uuidv7();
    const deviceId = uuidv7();
    const itemId = uuidv7();
    const slug = `shop-${businessId}`;
    const otherSlug = `shop-${otherId}`;
    const ownerAccount = client(root.accessToken);
    await ownerAccount.account.createBusiness({ id: businessId, name: "Test shop", stateCode: 29 });
    await ownerAccount.account.createBusiness({ id: otherId, name: "Other shop", stateCode: 29 });
    await pool.query(
      "insert into memberships(id,user_id,business_id,role) values($1,$2,$3,'staff')",
      [uuidv7(), staff.userId, businessId],
    );
    const ownerToken = await signAccessToken({
      sub: root.userId,
      biz: businessId,
      role: "owner",
      did: deviceId,
    });
    const owner = client(ownerToken);
    const other = client(
      await signAccessToken({ sub: root.userId, biz: otherId, role: "owner", did: null }),
    );
    const staffClient = client(
      await signAccessToken({ sub: staff.userId, biz: businessId, role: "staff", did: null }),
    );
    const buyer = client();
    await withTenant(businessId, async (tx) => {
      await tx.insert(devices).values({ id: deviceId, businessId, counterCode: "C1" });
      await tx.insert(items).values({
        id: itemId,
        businessId,
        name: "Online rice",
        salePricePaise: 10000,
        gstRateBp: 500,
        unit: "KG",
        showInOnlineStore: true,
      });
      await tx
        .insert(stockMovements)
        .values({ id: uuidv7(), businessId, itemId, reason: "opening", qtyMilli: 2000 });
    });
    const account = (
      await owner.bankAccounts.create({
        id: uuidv7(),
        mutationId: uuidv7(),
        name: "Test UPI account",
        details: null,
        upiId: "merchant@upi",
      })
    ).bankAccount;
    await owner.onlineStore.patch({
      mutationId: uuidv7(),
      baseVersion: 0,
      changes: {
        slug,
        published: true,
        minOrderPaise: 10000,
        deliveryChargePaise: 1000,
        deliveryGstRateBp: 500,
        freeDeliveryFromPaise: 21001,
        upiBankAccountId: account.id,
      },
    });
    await other.onlineStore.patch({
      mutationId: uuidv7(),
      baseVersion: 0,
      changes: { slug: otherSlug, published: true },
    });
    assert.deepEqual((await buyer.onlineStore.catalog(slug)).store.paymentMethods, ["cod", "upi"]);

    const credentials = { phone: phone(), password: "buyer test password" };
    const { accessToken: shopper } = await buyer.storefront.register(slug, credentials);
    await assert.rejects(
      () => buyer.storefront.login(slug, { ...credentials, password: "wrong" }),
      apiError(401),
    );
    await assert.rejects(() => buyer.storefront.register(slug, credentials), apiError(409));
    const { accessToken: reentered } = await buyer.storefront.login(slug, credentials);
    const differentCredentials = {
      ...credentials,
      phone: phone(),
    };
    const { accessToken: different } = await buyer.storefront.register(slug, differentCredentials);
    const profilePath = `${baseUrl}/storefronts/${slug}/profile`;
    assert.equal((await fetch(profilePath)).status, 401);
    const initialProfile = await fetch(profilePath, {
      headers: { authorization: `Bearer ${shopper}` },
    });
    assert.equal(initialProfile.headers.get("cache-control"), "no-store");
    assert.deepEqual(await initialProfile.json(), { phone: credentials.phone, profile: null });
    assert.deepEqual(await buyer.storefront.profile(slug, shopper), {
      phone: credentials.phone,
      profile: null,
    });
    assert.deepEqual(await buyer.storefront.profile(slug, different), {
      phone: differentCredentials.phone,
      profile: null,
    });
    await assert.rejects(() => buyer.storefront.profile(otherSlug, shopper), apiError(401));
    await assert.rejects(() => buyer.storefront.profile(slug, ownerToken), apiError(401));

    const shipping = {
      name: "Test Recipient",
      address: "Synthetic Test Road",
      stateCode: 29,
      city: "Bengaluru",
      pincode: "560001",
    };
    const profileSave = { mutationId: uuidv7(), profile: shipping };
    await assert.rejects(
      () => buyer.storefront.saveProfile(slug, ownerToken, profileSave),
      apiError(401),
    );
    await assert.rejects(
      () => buyer.storefront.saveProfile(otherSlug, shopper, profileSave),
      apiError(401),
    );
    const [savedProfile, retriedProfile] = await Promise.all([
      buyer.storefront.saveProfile(slug, shopper, profileSave),
      buyer.storefront.saveProfile(slug, shopper, profileSave),
    ]);
    assert.deepEqual(savedProfile, { phone: credentials.phone, profile: shipping });
    assert.deepEqual(retriedProfile, savedProfile);
    await assert.rejects(
      () => buyer.storefront.saveProfile(slug, different, profileSave),
      apiError(409),
    );
    assert.deepEqual(await buyer.storefront.profile(slug, reentered), savedProfile);
    assert.equal((await buyer.storefront.profile(slug, different)).profile, null);
    await assert.rejects(
      () =>
        buyer.storefront.saveProfile(slug, shopper, {
          ...profileSave,
          profile: { ...shipping, city: "Changed city" },
        }),
      apiError(409),
    );
    const invalidProfile = await fetch(profilePath, {
      method: "PUT",
      headers: { authorization: `Bearer ${shopper}`, "content-type": "application/json" },
      body: JSON.stringify({ mutationId: uuidv7(), profile: { ...shipping, pincode: "12" } }),
    });
    assert.equal(invalidProfile.status, 400);
    assert.equal(errorResponseSchema.parse(await invalidProfile.json()).error.code, "validation_failed");
    const checkout = { shipping, lines: [{ itemId, qtyMilli: 2000 }] };
    assert.deepEqual(await buyer.storefront.orders(slug, different), {
      orders: [],
      total: 0,
      page: 1,
      perPage: 25,
    });
    await assert.rejects(() => buyer.storefront.orders(otherSlug, shopper), apiError(401));
    await assert.rejects(() => buyer.storefront.orders(slug, ownerToken), apiError(401));
    const historyPath = `${baseUrl}/storefronts/${slug}/orders`;
    assert.equal((await fetch(historyPath)).status, 401);
    const invalidPage = await fetch(historyPath + "?perPage=0", {
      headers: { authorization: `Bearer ${shopper}` },
    });
    assert.equal(invalidPage.status, 400);
    assert.equal(errorResponseSchema.parse(await invalidPage.json()).error.code, "validation_failed");
    const unfiltered = await fetch(historyPath, {
      headers: { authorization: `Bearer ${shopper}` },
    });
    assert.equal(unfiltered.status, 200);
    assert.equal(unfiltered.headers.get("cache-control"), "no-store");
    await assert.rejects(() => buyer.storefront.quote(otherSlug, shopper, checkout), apiError(401));
    await assert.rejects(() => buyer.storefront.quote(slug, ownerToken, checkout), apiError(401));
    await assert.rejects(
      () =>
        buyer.storefront.quote(slug, shopper, { ...checkout, lines: [{ itemId, qtyMilli: 3000 }] }),
      apiError(409),
    );
    const quote = await buyer.storefront.quote(slug, shopper, checkout);
    assert.equal(quote.quote.merchandisePaise, 21000);
    assert.equal(quote.quote.deliveryPaise, 1050);
    assert.equal(quote.quote.totalPaise, 22050);

    // A store price change forces re-review and a bad token creates no order.
    await withTenant(businessId, (tx) =>
      tx.update(items).set({ salePricePaise: 10001 }).where(eq(items.id, itemId)),
    );
    const stale = { ...checkout, mutationId: uuidv7(), quoteToken: quote.quoteToken };
    await assert.rejects(
      () => buyer.storefront.submit(slug, shopper, stale),
      apiError(409, "checkout_changed"),
    );
    assert.equal((await owner.onlineOrders.list()).orders.length, 0);

    const fresh = await buyer.storefront.quote(slug, reentered, checkout);
    assert.equal(fresh.quote.deliveryPaise, 0);
    const submission = { ...checkout, mutationId: uuidv7(), quoteToken: fresh.quoteToken };
    const [receipt, replay] = await Promise.all([
      buyer.storefront.submit(slug, shopper, submission),
      buyer.storefront.submit(slug, reentered, submission),
    ]);
    assert.deepEqual(receipt, replay);
    const orderId = receipt.order.id;
    assert.equal(receipt.order.status, "open");
    assert.equal(receipt.order.upi, null);
    assert.deepEqual(await buyer.storefront.order(slug, shopper, orderId), receipt);
    await assert.rejects(() => buyer.storefront.order(slug, different, orderId), apiError(404));
    await assert.rejects(() => other.onlineOrders.detail(orderId), apiError(404));
    await assert.rejects(() => staffClient.onlineOrders.detail(orderId), apiError(403));
    const inbox = await owner.onlineOrders.list({
      q: receipt.order.quotationNumber,
      status: "open",
      startDate: receipt.order.date,
    });
    assert.deepEqual(
      inbox.orders.map((order) => order.id),
      [orderId],
    );

    const quoteUpi = await buyer.storefront.quote(slug, shopper, {
      ...checkout,
      paymentMethod: "upi",
    });
    const upi = await buyer.storefront.submit(slug, shopper, {
      ...checkout,
      paymentMethod: "upi",
      quoteToken: quoteUpi.quoteToken,
      mutationId: uuidv7(),
    });
    assert.match(upi.order.upi?.upiUri ?? "", /merchant%40upi/);
    assert.equal(
      (await owner.onlineOrders.detail(upi.order.id)).order.upiBankAccountId,
      account.id,
    );
    const cancelled = await owner.onlineOrders.cancel(upi.order.id, {
      mutationId: uuidv7(),
      baseVersion: 1,
      reason: "Fixture cancellation",
    });
    assert.equal(cancelled.order.status, "cancelled");
    assert.equal((await buyer.storefront.order(slug, shopper, upi.order.id)).order.upi, null);
    const pageOne = await buyer.storefront.orders(slug, shopper, { page: 1, perPage: 1 });
    assert.deepEqual(pageOne, {
      orders: [
        {
          id: upi.order.id,
          quotationNumber: upi.order.quotationNumber,
          date: upi.order.date,
          expiresOn: upi.order.expiresOn,
          createdAt: upi.order.createdAt,
          status: "cancelled",
          paymentMethod: "upi",
          totalPaise: upi.order.totalPaise,
          version: 2,
          itemCount: 1,
        },
      ],
      total: 2,
      page: 1,
      perPage: 1,
    });
    const pageTwo = await buyer.storefront.orders(slug, reentered, { page: 2, perPage: 1 });
    assert.deepEqual(
      pageTwo.orders.map((order) => [order.id, order.status, order.paymentMethod]),
      [[orderId, "open", "cod"]],
    );
    assert.equal(pageTwo.total, 2);
    assert.deepEqual(await buyer.storefront.orders(slug, shopper, { page: 3, perPage: 1 }), {
      orders: [],
      total: 2,
      page: 3,
      perPage: 1,
    });
    assert.equal((await buyer.storefront.orders(slug, different)).total, 0);

    await db.transaction(async (tx) => {
      const noTenant = await tx.execute(sql`select id from online_orders`);
      assert.deepEqual(noTenant.rows, []);
    });
    await assert.rejects(() =>
      withTenant(businessId, (tx) =>
        tx.execute(sql`update online_orders set customer_name = 'Changed' where id = ${orderId}`),
      ),
    );
    const before = await withTenant(businessId, (tx) =>
      tx.execute(sql`
    select (select count(*) from posted_transactions) as transactions,
           (select sum(qty_milli) from stock_movements) as stock,
           (select count(*) from ledger_entries) as ledger`),
    );
    assert.deepEqual(before.rows, [{ transactions: 0, stock: "2000", ledger: 0 }]);

    const party = (
      await owner.parties.create({
        id: uuidv7(),
        mutationId: uuidv7(),
        name: "Customer",
        stateCode: 29,
      })
    ).party;
    const date = day.format(new Date());
    const [year, month] = date.split("-").map(Number);
    const draft = {
      baseVersion: 1,
      invoice: {
        id: uuidv7(),
        kind: "sale" as const,
        date,
        partyId: party.id,
        lines: fresh.quote.lines.map((line) => ({
          id: uuidv7(),
          itemId: line.itemId,
          qtyMilli: line.qtyMilli,
          sellingUnit: line.unit,
          ratePaise: line.ratePaise,
          gstRateBp: line.gstRateBp,
          cessRateBp: line.cessRateBp,
          rateIsInclusive: line.rateIsInclusive,
          discountPaise: 0,
        })),
      },
    };
    const preview = await owner.onlineOrders.invoicePreview(orderId, draft);
    assert.equal(preview.preview.canPost, true);
    assert.ok(preview.reviewToken);
    assert.equal(preview.preview.invoice.totals.totalPaise, fresh.quote.totalPaise);
    assert.deepEqual(preview.preview.invoice.shippingAddressSnapshot, { id: orderId, ...shipping });

    const post = {
      ...draft,
      number: formatInvoiceNumber("C1", financialYearTag(year!, month!), 1),
      mutationId: uuidv7(),
      reviewToken: preview.reviewToken,
    };
    const movement = async (qtyMilli: number) =>
      withTenant(businessId, (tx) =>
        tx.insert(stockMovements).values({
          id: uuidv7(),
          businessId,
          itemId,
          qtyMilli,
          reason: "adjustment",
          effectiveDate: date,
        }),
      );
    await movement(-1000);
    const blocked = await owner.onlineOrders.invoicePreview(orderId, draft);
    assert.equal(blocked.reviewToken, null);
    assert.ok(blocked.preview.issues.some((issue) => issue.code === "insufficient_stock"));
    await assert.rejects(
      () => owner.onlineOrders.invoice(orderId, post),
      apiError(409, "invoice_review_required"),
    );
    assert.equal((await owner.onlineOrders.detail(orderId)).order.status, "open");
    await movement(1000);

    await assert.rejects(
      () =>
        owner.onlineOrders.invoice(orderId, {
          ...post,
          invoice: { ...post.invoice, note: "Changed after preview" },
        }),
      apiError(409, "invoice_review_required"),
    );
    const competing = { ...post, mutationId: uuidv7() };
    const outcomes = await Promise.allSettled([
      owner.onlineOrders.invoice(orderId, post),
      owner.onlineOrders.invoice(orderId, competing),
    ]);
    const firstWon = outcomes[0].status === "fulfilled";
    const winningResult = firstWon ? outcomes[0] : outcomes[1];
    assert.ok(winningResult.status === "fulfilled");
    assert.deepEqual(
      await owner.onlineOrders.invoice(orderId, firstWon ? post : competing),
      winningResult.value,
    );
    assert.equal(outcomes.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(
      outcomes.filter((result) => result.status === "rejected" && apiError(409)(result.reason))
        .length,
      1,
    );
    const linked = (await owner.onlineOrders.detail(orderId)).order;
    assert.equal(linked.invoiceId, draft.invoice.id);
    assert.equal(linked.status, "invoiced");
    assert.deepEqual(linked.quote, fresh.quote);

    const after = await withTenant(businessId, (tx) =>
      tx.execute(sql`
    select (select count(*) from posted_transactions where kind = 'sale') as sales,
           (select sum(qty_milli) from stock_movements) as stock,
           (select count(*) from ledger_entries where kind = 'sale') as ledger`),
    );
    assert.deepEqual(after.rows, [{ sales: 1, stock: "0", ledger: 1 }]);

    const edited = await owner.transactions.revise(draft.invoice.id, {
      id: uuidv7(),
      mutationId: uuidv7(),
      baseVersion: 1,
      effectiveDate: date,
      reason: "Clarify note",
      invoice: {
        lines: preview.preview.input.lines,
        supplyType: "intra",
        note: "Delivery confirmed",
      },
    });
    assert.deepEqual(edited.transaction.shippingAddressSnapshot, { id: orderId, ...shipping });

    const paymentRequest = {
      id: uuidv7(),
      mutationId: uuidv7(),
      partyId: party.id,
      kind: "payment-in" as const,
      number: "COD-1",
      date,
      payments: [{ amountPaise: fresh.quote.totalPaise, mode: "cash" as const }],
      allocations: [{ transactionId: draft.invoice.id, amountPaise: fresh.quote.totalPaise }],
    };
    const payment = await owner.transactions.createPayment(paymentRequest);
    assert.deepEqual(await owner.transactions.createPayment(paymentRequest), payment);
    assert.equal((await owner.transactions.get(draft.invoice.id)).status, "paid");

    await owner.items.patchPricing(itemId, {
      mutationId: uuidv7(),
      baseVersion: 0,
      wholesale: { pricePaise: 8000, priceIncludesTax: false, minQtyMilli: 2000 },
    });
    await owner.onlineStore.patch({
      mutationId: uuidv7(),
      baseVersion: 1,
      changes: { wholesaleEnabled: true, limitOrdersToStock: false },
    });
    assert.equal((await buyer.onlineStore.catalog(slug)).items[0]?.wholesale?.minQtyMilli, 2000);
    assert.equal(
      (await buyer.storefront.quote(slug, shopper, checkout)).quote.lines[0]?.ratePaise,
      8000,
    );

    const sync = await withTenant(businessId, (tx) =>
      tx.execute(sql`select payload from sync_log where entity = 'online-order'`),
    );
    assert.equal(sync.rows.length, 4);
    assert.ok(!JSON.stringify(sync.rows).includes(shipping.name));

    const differentQuote = await buyer.storefront.quote(slug, different, checkout);
    const differentOrder = await buyer.storefront.submit(slug, different, {
      ...checkout,
      mutationId: uuidv7(),
      quoteToken: differentQuote.quoteToken,
    });
    const originalHistory = await buyer.storefront.orders(slug, shopper);
    assert.equal(originalHistory.total, 2);
    assert.deepEqual(
      originalHistory.orders.map((order) => [order.id, order.status]),
      [
        [upi.order.id, "cancelled"],
        [orderId, "invoiced"],
      ],
    );
    const differentHistory = await buyer.storefront.orders(slug, different);
    assert.equal(differentHistory.total, 1);
    assert.deepEqual(
      differentHistory.orders.map((order) => order.id),
      [differentOrder.order.id],
    );
  },
);
