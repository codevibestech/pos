import { test, expect, type Page } from "@playwright/test";
import { createApiClient } from "@pos/api-client";
import {
  businessProfileSchema,
  defaultInvoiceSettingsValues,
  defaultOnlineStoreValues,
  inventoryListResponseSchema,
  onlineInvoicePreviewSchema,
  onlineInvoiceSubmitSchema,
  onlineOrderDetailResponseSchema,
  onlineOrderSubmitSchema,
  onlineQuoteSchema,
  onlineStoreSettingsResponseSchema,
  type OnlineShopperProfile,
  postedTransactionSchema,
  previewInvoiceResponseSchema,
  saveOnlineShopperProfileSchema,
  storefrontCatalogResponseSchema,
  createTransactionSchema,
} from "@pos/contracts";
import { calcInvoiceWithPricing } from "@pos/domain";
import { auditBusinessId, auditUserId, mockEditableParty } from "./api-request-fixture";
import { account, api, origin, phone } from "./fixtures";

const orderId = "01900000-0000-7000-8000-000000000030";
const itemId = "01900000-0000-7000-8000-000000000031";
const deviceId = "01900000-0000-7000-8000-000000000032";
const chargeId = "01900000-0000-7000-8000-000000000033";
const stamp = "2026-11-28T00:00:00Z";
const slug = "integration-store";
const base = "/app/home/vouchers/online_orders";
const shop = "/store/" + slug;
const token = "synthetic-shopper-access-token";
const shipping = {
  name: "Online recipient",
  address: "Sample road",
  city: "Pune",
  pincode: "411001",
  stateCode: 27,
};

for (const screen of ["orders", "quotation"] as const) {
  test(`${screen} uses the shared skeleton and reads each endpoint once on load`, async ({ page }) => {
    const state = await fixture(page);
    const initialRead = screen === "orders" ? "/api/online-orders?offset=0&limit=25" : `/api/online-orders/${orderId}`;
    const countReads = (path: string) => state.calls.filter((call) => call.method === "GET" && call.path === path).length;
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    let releaseProfile!: () => void;
    const profilePending = new Promise<void>(resolve => { releaseProfile = resolve; });
    const endpoint = screen === "orders" ? /\/api\/online-orders\?/ : new RegExp(`/api/online-orders/${orderId}$`);
    await page.route(endpoint, async route => { await pending; await route.fallback(); });
    if (screen === "quotation") {
      await page.route("**/api/businesses/current", async (route) => {
        await profilePending;
        await route.fallback();
      });
    }
    try {
      await page.goto(screen === "orders" ? base : `/app/home/vouchers/quotation/view/${orderId}`);
      await expect(page.locator(".pos-skeleton-panel").first()).toBeVisible();
      await expect(page.getByText(screen === "orders" ? "Loading orders" : "Loading quotation", { exact: true })).toHaveClass("sr-only");
      release();
      await expect(page.locator(".pos-skeleton-panel")).toHaveCount(0);
      await expect(page.getByRole("heading", { name: screen === "orders" ? "Online Orders" : /Quotation\/Estimate #/ })).toBeVisible();
      if (screen === "quotation") {
        const phone = page.getByText("Mobile +919000000001", { exact: true });
        await expect(phone).toHaveCount(0);
        releaseProfile();
        await expect(phone).toBeVisible();
        expect(countReads("/api/businesses/current")).toBe(1);
      } else {
        await expect(page.getByRole("textbox", { name: "Store URL" })).toBeVisible();
        expect(countReads("/api/businesses/current")).toBe(0);
      }
      expect(countReads(initialRead)).toBe(1);
      expect(countReads("/api/businesses/current/online-store")).toBe(1);
      if (screen === "orders") {
        await page.getByRole("button", { name: "Refresh", exact: true }).click();
        await expect.poll(() => countReads(initialRead)).toBe(2);
        await expect(page.getByRole("button", { name: "ON-000007", exact: true })).toBeVisible();
      }
    } finally {
      release();
      releaseProfile();
    }
  });
}

async function fixture(page: Page) {
  const party = await mockEditableParty(page);
  await page.addInitScript(
    ({ deviceId }) => {
      const session = JSON.parse(localStorage.getItem("pos.web.session.v1")!);
      localStorage.setItem(
        "pos.web.session.v1",
        JSON.stringify({ ...session, deviceId, counterCode: "C7" }),
      );
    },
    { deviceId },
  );
  const control = {
    role: "owner",
    lostOrder: false,
    changedOrder: false,
    lostInvoice: false,
    rejectInvoice: false,
    unavailable: false,
    settingsConflict: false,
    historyFailure: 0,
    historyPaged: false,
    profileReadFailure: false,
  };
  let shopperProfile: OnlineShopperProfile | null = null;
  const calls: { path: string; method: string; body: any; authorization: string | undefined }[] =
    [];
  const quote = onlineQuoteSchema.parse({
    shipping,
    paymentMethod: "cod",
    supplyType: "intra",
    lines: [
      {
        itemId,
        name: "Online service",
        unit: "UNT",
        qtyMilli: 1000,
        ratePaise: 10000,
        gstRateBp: 1800,
        cessRateBp: 0,
        rateIsInclusive: false,
        totalPaise: 11800,
      },
    ],
    merchandisePaise: 11800,
    merchandiseTaxPaise: 1800,
    deliveryCharge: {
      id: chargeId,
      name: "Delivery",
      amountPaise: 1000,
      gstRateBp: 1800,
      cessRateBp: 0,
    },
    deliveryPaise: 1180,
    totalPaise: 12980,
  });
  let order = onlineOrderDetailResponseSchema.parse({
    order: {
      id: orderId,
      quotationNumber: "ON-000007",
      date: "2026-11-28",
      expiresOn: "2026-12-28",
      status: "open",
      paymentMethod: "cod",
      totalPaise: quote.totalPaise,
      version: 1,
      createdAt: stamp,
      customerName: shipping.name,
      customerPhone: "+919000000003",
      invoiceId: null,
      quote,
      upiBankAccountId: null,
      cancellationReason: null,
    },
  }).order;
  let settings = onlineStoreSettingsResponseSchema.parse({
    onlineStore: {
      businessId: auditBusinessId,
      slug,
      published: true,
      version: 1,
      updatedAt: stamp,
      updatedByUserId: auditUserId,
      values: {
        ...defaultOnlineStoreValues,
        deliveryChargePaise: 1000,
        deliveryGstRateBp: 1800,
        showBusinessPhone: true,
      },
    },
  });
  const business = businessProfileSchema.parse({
    id: auditBusinessId,
    name: "Online fixture",
    phone: "+919000000001",
    email: null,
    billingAddress: null,
    stateCode: 27,
    pincode: null,
    city: null,
    gstRegistered: false,
    gstin: null,
    panNumber: null,
    businessTypes: [],
    industryType: null,
    registrationType: null,
    customFields: [],
    version: 1,
    updatedAt: stamp,
    updatedByUserId: auditUserId,
  });
  const catalog = inventoryListResponseSchema.parse({
    items: [
      {
        id: itemId,
        businessId: auditBusinessId,
        name: "Online service",
        type: "service",
        hsn: null,
        unit: "UNT",
        salePricePaise: 15000,
        purchasePricePaise: 0,
        gstRateBp: 1800,
        cessRateBp: 0,
        priceIsInclusive: 0,
        lowStockAtMilli: null,
        version: 1,
        createdAt: stamp,
        updatedAt: stamp,
        deletedAt: null,
        stockQtyMilli: 0,
        lowStock: false,
      },
    ],
    lowStockCount: 0,
  });
  const publicCatalog = storefrontCatalogResponseSchema.parse({
    store: {
      name: "Online fixture",
      slug,
      phone: "+919000000001",
      tagline: "Test store",
      orderPolicy: "Contact the store for fulfilment.",
      minOrderPaise: 0,
      deliveryChargePaise: 1000,
      deliveryGstRateBp: 1800,
      freeDeliveryFromPaise: null,
      limitOrdersToStock: true,
      paymentMethods: ["cod", "upi"],
    },
    categories: [{ id: chargeId, name: "Services" }],
    items: [
      {
        id: itemId,
        name: "Online service",
        description: "Synthetic item",
        category: { id: chargeId, name: "Services" },
        unit: "UNT",
        salePricePaise: 10000,
        wholesale: null,
        gstRateBp: 1800,
        cessRateBp: 0,
        priceIsInclusive: false,
        inStock: null,
      },
    ],
    nextOffset: 30,
  });
  const saved = new Map<string, ReturnType<typeof postedTransactionSchema.parse>>();
  const previews: ReturnType<typeof onlineInvoicePreviewSchema.parse>[] = [];
  const posts: ReturnType<typeof onlineInvoiceSubmitSchema.parse>[] = [];
  const orderPosts: ReturnType<typeof onlineOrderSubmitSchema.parse>[] = [];
  let quoteCount = 0;
  const shopperResult = () => {
    const {
      customerName: _customerName,
      customerPhone: _customerPhone,
      invoiceId: _invoiceId,
      quote: _quote,
      upiBankAccountId: _upiBankAccountId,
      cancellationReason: _cancellationReason,
      ...summary
    } = order;
    return {
      order: {
        ...summary,
        upi:
          order.paymentMethod === "upi" && order.status === "open"
            ? {
                upiUri: "upi://pay?pa=test%40upi",
                svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100"/></svg>',
              }
            : null,
      },
    };
  };
  function makeInvoice(input: ReturnType<typeof createTransactionSchema.parse>) {
    const {
      lines: amounts,
      pricing,
      ...totals
    } = calcInvoiceWithPricing(input.lines, input.supplyType, input);
    const {
      mutationId: _mutationId,
      roundOff: _roundOff,
      additionalCharges: _additionalCharges,
      invoiceDiscount: _invoiceDiscount,
      manualRoundOffPaise: _manualRoundOffPaise,
      ...facts
    } = input;
    return postedTransactionSchema.parse({
      ...facts,
      businessId: auditBusinessId,
      createdByUserId: auditUserId,
      deviceId,
      partyNameSnapshot: party.profile().name,
      partyGstinSnapshot: null,
      partyAddressSnapshot: null,
      sourceId: null,
      shippingAddressSnapshot: { id: orderId, ...shipping },
      lines: input.lines.map((line, index) => ({
        ...line,
        ...amounts[index],
        nameSnapshot: "Online service",
        hsnSnapshot: null,
        unitSnapshot: "UNT",
        itemTypeSnapshot: "service",
        sourceLineId: null,
      })),
      ...(pricing ? { pricing } : {}),
      totals,
      balanceEffectPaise: totals.totalPaise,
      createdAt: stamp,
    });
  }
  const transactionResponse = (transaction: ReturnType<typeof postedTransactionSchema.parse>) => ({
    transaction,
    cancellation: null,
    settledPaise: 0,
    remainingPaise: transaction.totals.totalPaise,
    unallocatedPaise: 0,
    isOverdue: false,
    status: "unpaid",
  });
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname,
      method = req.method();
    const body = req.postData() ? req.postDataJSON() : null;
    const tracked = {
      path: path + url.search,
      method,
      body,
      authorization: req.headers().authorization,
    };
    const ok = (json: unknown) => route.fulfill({ json });
    if (path === "/api/account/me")
      return ok({ userId: auditUserId, businessId: auditBusinessId, role: control.role, deviceId });
    if (path === "/api/businesses/current") {
      calls.push(tracked);
      return ok({ business });
    }
    if (path === "/api/inventory/items") return ok(catalog);
    if (path === "/api/inventory/items/search") {
      calls.push(tracked);
      return ok({ items: catalog.items, page: 1, perPage: 25, totalCount: catalog.items.length });
    }
    if (path === "/api/businesses/current/online-store") {
      calls.push(tracked);
      if (method === "PATCH") {
        if (control.settingsConflict)
          return route.fulfill({
            status: 409,
            json: {
              error: { code: "conflict", message: "Store settings changed on another device" },
            },
          });
        const { slug, published, ...changes } = body.changes;
        settings = onlineStoreSettingsResponseSchema.parse({
          onlineStore: {
            ...settings.onlineStore,
            slug: slug ?? settings.onlineStore.slug,
            published: published ?? settings.onlineStore.published,
            version: settings.onlineStore.version + 1,
            values: { ...settings.onlineStore.values, ...changes },
          },
        });
      }
      return ok(settings);
    }
    if (path === "/api/online-orders") {
      calls.push(tracked);
      const {
        quote: _quote,
        upiBankAccountId: _upiBankAccountId,
        cancellationReason: _cancellationReason,
        ...summary
      } = order;
      return ok({
        orders: [summary],
        nextOffset: url.searchParams.get("offset") === "0" ? 25 : null,
      });
    }
    if (path === "/api/online-orders/" + orderId) {
      calls.push(tracked);
      return ok({ order });
    }
    if (path === "/api/online-orders/" + orderId + "/cancel") {
      calls.push(tracked);
      order = { ...order, status: "cancelled", version: 2, cancellationReason: body.reason };
      return ok({ order });
    }
    if (path === "/api/online-orders/" + orderId + "/invoice-preview") {
      calls.push(tracked);
      const input = onlineInvoicePreviewSchema.parse(body);
      previews.push(input);
      const resolved = createTransactionSchema.parse({
        ...input.invoice,
        supplyType: input.invoice.supplyType ?? "intra",
        number: "INV/C7/2627/0001",
        mutationId: deviceId,
      });
      const { number: _requestedNumber, mutationId: _mutationId, ...normalized } = resolved;
      const {
        number: _postedNumber,
        createdAt: _createdAt,
        createdByUserId: _createdByUserId,
        deviceId: _deviceId,
        ...invoice
      } = makeInvoice(resolved);
      const preview = previewInvoiceResponseSchema.parse({
        input: normalized,
        invoice,
        party: {
          id: party.id,
          version: 1,
          name: party.profile().name,
          address: null,
          shipping: party.profile().shipping,
          balancePaise: 0,
          creditLimitPaise: null,
          suggestedDueDate: normalized.date,
        },
        settings: {
          version: 0,
          values: defaultInvoiceSettingsValues(),
          terms: "",
          bankAccountId: null,
          paymentQrBankAccountId: null,
        },
        availability: [],
        issues: [],
        canPost: true,
        warnings: [],
        priceSources: normalized.lines.map((line) => ({
          lineId: line.id,
          source: "override",
          pricingVersion: 0,
        })),
      });
      return ok({ order, preview, reviewToken: "synthetic-invoice-review-token" });
    }
    if (path === "/api/online-orders/" + orderId + "/invoice") {
      calls.push(tracked);
      const input = onlineInvoiceSubmitSchema.parse(body);
      posts.push(input);
      if (control.rejectInvoice) {
        control.rejectInvoice = false;
        return route.fulfill({
          status: 409,
          json: {
            error: {
              code: "invoice_review_required",
              message: "Invoice data changed. Preview and review again.",
            },
          },
        });
      }
      const transaction = makeInvoice(
        createTransactionSchema.parse({
          ...input.invoice,
          supplyType: input.invoice.supplyType ?? "intra",
          number: input.number,
          mutationId: input.mutationId,
        }),
      );
      saved.set(transaction.id, transaction);
      order = { ...order, status: "invoiced", version: 2, invoiceId: transaction.id };
      if (control.lostInvoice && posts.length === 1)
        return route.fulfill({
          status: 503,
          json: { error: { code: "unavailable", message: "Response lost after commit" } },
        });
      return ok({ order, invoice: transactionResponse(transaction) });
    }
    if (path.startsWith("/api/transactions/") && saved.has(path.split("/").at(-1)!))
      return ok(transactionResponse(saved.get(path.split("/").at(-1)!)!));
    if (path.startsWith("/api/storefronts/")) {
      calls.push(tracked);
      if (control.unavailable)
        return route.fulfill({
          status: 404,
          json: { error: { code: "not_found", message: "Store unavailable" } },
        });
      if (path.endsWith("/catalog"))
        return ok({
          ...publicCatalog,
          ...(url.searchParams.get("offset") === "30" ? { items: [], nextOffset: null } : {}),
        });
      if (path.endsWith("/auth/login") || path.endsWith("/auth/register"))
        return ok({ accessToken: token, expiresAt: new Date(Date.now() + 3600000).toISOString() });
      if (path.endsWith("/profile")) {
        expect(tracked.authorization).toBe("Bearer " + token);
        if (method === "PUT") {
          shopperProfile = saveOnlineShopperProfileSchema.parse(body).profile;
        } else if (control.profileReadFailure) {
          return route.fulfill({
            status: 503,
            json: { error: { code: "unavailable", message: "Profile unavailable" } },
          });
        }
        return ok({ phone: order.customerPhone, profile: shopperProfile });
      }
      if (path.endsWith("/checkout/quote")) {
        quoteCount++;
        return ok({
          quote: { ...quote, shipping: body.shipping, paymentMethod: body.paymentMethod },
          quoteToken: "synthetic-checkout-review-token-" + quoteCount,
          expiresAt: new Date(Date.now() + 600000).toISOString(),
        });
      }
      if (path.endsWith("/orders") && method === "POST") {
        const input = onlineOrderSubmitSchema.parse(body);
        orderPosts.push(input);
        if (control.changedOrder && orderPosts.length === 1)
          return route.fulfill({
            status: 409,
            json: { error: { code: "checkout_changed", message: "Get a new quote and review it" } },
          });
        order = {
          ...order,
          quote: { ...quote, shipping: input.shipping, paymentMethod: input.paymentMethod },
          paymentMethod: input.paymentMethod,
        };
        if (control.lostOrder && orderPosts.length === 1)
          return route.fulfill({
            status: 503,
            json: { error: { code: "unavailable", message: "Response lost after commit" } },
          });
        return ok(shopperResult());
      }
      if (path.endsWith("/orders")) {
        if (control.historyFailure)
          return route.fulfill({ status: control.historyFailure, json: { error: { code: "unavailable", message: "History unavailable" } } });
        const page = Number(url.searchParams.get("page"));
        const perPage = Number(url.searchParams.get("perPage"));
        const { upi: _upi, ...summary } = shopperResult().order;
        const row = { ...summary, itemCount: order.quote.lines.length };
        const orders = control.historyPaged && page === 1
          ? Array.from({ length: perPage }, (_, index) => ({ ...row, id: crypto.randomUUID(), quotationNumber: `ON-PAGED-${index + 1}` }))
          : [row];
        return ok({ orders, page, perPage, total: control.historyPaged ? perPage + 1 : 1 });
      }
      if (path.endsWith("/orders/" + orderId)) return ok(shopperResult());
    }
    return route.fallback();
  });
  async function checkout(register = true, stopAtAddress = false) {
    await page.goto(shop);
    await page.getByRole("button", { name: "+ ADD", exact: true }).click();
    await page.getByRole("link", { name: "1 items", exact: true }).click();
    await page.getByRole("button", { name: "Checkout", exact: true }).click();
    let dialog = page.getByRole("dialog", { name: "Sign in to store", exact: true });
    if (register) {
      await dialog.getByRole("button", { name: "Create an account", exact: true }).click();
      dialog = page.getByRole("dialog", { name: "Create store account", exact: true });
    }
    await dialog.getByRole("textbox", { name: "Mobile number", exact: true }).fill("9000000003");
    await dialog.locator('input[name="password"]').fill("Synthetic password");
    await dialog
      .getByRole("button", { name: register ? "Create account" : "Sign in", exact: true })
      .click();
    const address = page.getByRole("dialog", { name: "Add Delivery Address", exact: true });
    await expect(address).toBeVisible();
    if (stopAtAddress) return;
    await address.getByRole("button", { name: "Save address", exact: true }).click();
    await expect(address.getByRole("textbox", { name: "Your name", exact: true })).toBeFocused();
    await address.getByRole("textbox", { name: "Your name", exact: true }).fill(shipping.name);
    await address.getByRole("combobox", { name: "State", exact: true }).selectOption("27");
    await address.getByRole("textbox", { name: "City", exact: true }).fill(shipping.city);
    await address.getByRole("textbox", { name: "PIN code", exact: true }).fill(shipping.pincode);
    await address
      .getByRole("textbox", { name: "Address details", exact: true })
      .fill(shipping.address);
    await address.getByRole("button", { name: "Save address", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  async function conversion() {
    await page.goto("/app/home/vouchers/quotation/create/" + orderId);
    await page.getByRole("button", { name: "+ Add Party", exact: true }).click();
    await page
      .getByRole("button", { name: party.profile().name + " Balance unavailable", exact: true })
      .click();
    await page.getByRole("textbox", { name: "Invoice sequence", exact: true }).fill("1");
  }
  return {
    ...party,
    control,
    calls,
    quote,
    orderPosts,
    posts,
    previews,
    checkout,
    conversion,
    settings: () => settings,
    publicCatalog,
    quoteCount: () => quoteCount,
  };
}

test("live settings preserve hidden delivery GST, reject conflicts without losing edits and guard repeated Save", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.goto(base + "/general-settings");
  await expect(page.getByLabel("Company phone number (country code required)")).toHaveValue(
    "+919000000001",
  );
  await expect(page.getByLabel("Company phone number (country code required)")).toHaveAttribute(
    "readonly",
    "",
  );
  await page.getByLabel("Business Tagline", { exact: true }).fill("Live updated tagline");
  state.control.settingsConflict = true;
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByText("Store settings changed on another device", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Business Tagline", { exact: true })).toHaveValue(
    "Live updated tagline",
  );
  state.control.settingsConflict = false;
  await page.getByRole("button", { name: "Save", exact: true }).evaluate((el) => {
    for (let i = 0; i < 3; i++) (el as HTMLButtonElement).click();
  });
  await expect(page.getByText("Store settings saved", { exact: true })).toBeVisible();
  const writes = state.calls.filter((call) => call.method === "PATCH");
  expect(writes).toHaveLength(2);
  expect(writes[1]!.body.changes).toEqual({ tagline: "Live updated tagline" });
  expect(state.settings().onlineStore.values.deliveryGstRateBp).toBe(1800);
  await page.reload();
  await expect(page.getByLabel("Business Tagline", { exact: true })).toHaveValue(
    "Live updated tagline",
  );
});

test("merchant inbox uses real summaries and pages; managers can read without conversion or cancellation", async ({
  page,
}) => {
  const state = await fixture(page);
  state.control.role = "manager";
  await page.goto(base);
  await expect(page.getByRole("button", { name: "ON-000007", exact: true })).toBeVisible();
  expect(state.calls.filter((call) => call.path === "/api/online-orders/" + orderId)).toHaveLength(
    0,
  );
  await expect(page.getByText(/Total unavailable/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Date ↓", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect.poll(() => state.calls.some((call) => call.path.includes("offset=25"))).toBe(true);
  await page.getByRole("button", { name: "ON-000007", exact: true }).click();
  await expect(page.getByRole("link", { name: "Convert to Invoice", exact: true })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(page.getByRole("button", { name: "Cancel order", exact: true })).toBeDisabled();
});

test("password checkout reviews server totals and replays the exact order after a lost response and reload", async ({
  page,
}) => {
  const state = await fixture(page);
  state.control.lostOrder = true;
  await state.checkout();
  await page.getByRole("radio", { name: "Pay cash on delivery", exact: true }).check();
  await expect(page.locator(".store-summary")).toContainText("₹129.80");
  await page.getByRole("button", { name: "Confirm Order", exact: true }).evaluate((el) => {
    for (let i = 0; i < 3; i++) (el as HTMLButtonElement).click();
  });
  await expect(
    page.getByRole("button", { name: "Retry original order", exact: true }),
  ).toBeVisible();
  expect(state.orderPosts).toHaveLength(1);
  await page.reload();
  await page.getByRole("button", { name: "Retry original order", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Order Successfully Placed!", exact: true }),
  ).toBeVisible();
  expect(state.orderPosts).toHaveLength(2);
  expect(state.orderPosts[1]).toEqual(state.orderPosts[0]);
  expect(state.quoteCount()).toBe(1);
  const shopperCalls = state.calls.filter((call) => call.path.startsWith("/api/storefronts/"));
  expect(shopperCalls.every((call) => call.authorization !== "Bearer synthetic-access")).toBe(true);
  await page.reload();
  await expect(
    page.getByText(
      "Full shipping details are unavailable here. Contact the store with your order number.",
      { exact: true },
    ),
  ).toBeVisible();
  await page.goto(shop + "/account/past-orders");
  await expect(page.getByRole("heading", { name: "Order #ON-000007" })).toBeVisible();
});

test("Profile retries a failed read and restores the address saved at checkout", async ({ page }) => {
  const state = await fixture(page);
  await state.checkout();
  state.control.profileReadFailure = true;
  await page.goto(shop + "/account/profile");
  await expect(page.getByRole("alert")).toHaveText("Profile unavailable");
  await expect(page.getByRole("textbox", { name: "Your name", exact: true })).toHaveCount(0);
  state.control.profileReadFailure = false;
  await page.getByRole("button", { name: "Retry loading profile", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Profile", exact: true })).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Address details", exact: true })).toHaveValue(shipping.address);
  await expect(page.getByRole("textbox", { name: "Mobile number", exact: true })).toHaveAttribute("readonly", "");
});

async function signInForOrders(page: Page, credentials: { phone: string; password: string }) {
  await page.getByRole("button", { name: "Sign in with mobile", exact: true }).click();
  const login = page.getByRole("dialog", { name: "Sign in to store", exact: true });
  await login.getByRole("textbox", { name: "Mobile number", exact: true }).fill(credentials.phone.slice(-10));
  await login.locator('input[name="password"]').fill(credentials.password);
  await login.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("Past Orders retries failed reads, pages on the server and clears an expired shopper session", async ({ page }) => {
  const state = await fixture(page);
  state.control.historyPaged = true;
  state.control.historyFailure = 503;
  await page.goto(shop + "/account/past-orders");
  await expect(page.getByText("Sign in to view your orders from this store.")).toBeVisible();
  await signInForOrders(page, { phone: "+919000000003", password: "Synthetic password" });
  await expect(page.getByRole("alert")).toHaveText("Could not load past orders.");
  await expect(page.getByText("No orders yet.")).toHaveCount(0);

  state.control.historyFailure = 0;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Order #ON-PAGED-1", exact: true })).toBeVisible();
  await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  let releasePage!: () => void;
  const pageResponse = new Promise<void>((resolve) => { releasePage = resolve; });
  await page.route(/\/orders\?page=2&/, async (route) => { await pageResponse; await route.fallback(); });
  try {
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByText("Loading past orders", { exact: true })).toHaveClass("sr-only");
    await expect(page.getByRole("heading", { name: "Order #ON-PAGED-1", exact: true })).toHaveCount(0);
  } finally {
    releasePage();
  }
  await expect(page.getByRole("heading", { name: "Order #ON-000007", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Order Details", exact: true }).click();
  const details = page.getByRole("dialog", { name: "Order details", exact: true });
  await expect(details.getByText("Status: open", { exact: true })).toBeVisible();
  await details.getByRole("button", { name: "Close order details", exact: true }).click();

  state.control.historyFailure = 401;
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Sign in to store", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Order #ON-000007", exact: true })).toHaveCount(0);
  const historyCalls = state.calls.filter(({ path }) => path.startsWith(`/api/storefronts/${slug}/orders?`));
  expect(historyCalls.map(({ path }) => new URL(path, origin).searchParams.get("page"))).toEqual(["1", "1", "2", "1"]);
  expect(historyCalls.map(({ authorization }) => authorization)).toEqual(Array(4).fill(`Bearer ${token}`));
  expect(state.calls.filter(({ path }) => path === `/api/storefronts/${slug}/orders/${orderId}`)).toHaveLength(1);
});

test("Past Orders loads the original shopper's real orders in a fresh browser session", async ({ page, browser, request }) => {
  const { session } = await account(request);
  const connect = (accessToken: string | null) => createApiClient({
    baseUrl: api,
    tokens: {
      getAccessToken: async () => accessToken,
      getRefreshToken: async () => null,
      saveTokens: async () => {},
      clearTokens: async () => {},
    },
  });
  const owner = connect(session.accessToken);
  const { business } = await owner.businesses.current();
  await owner.businesses.patch({ mutationId: crypto.randomUUID(), baseVersion: business.version, changes: { stateCode: 27 } });
  const realSlug = `past-orders-${crypto.randomUUID()}`;
  await owner.onlineStore.patch({ mutationId: crypto.randomUUID(), baseVersion: 0, changes: { slug: realSlug, published: true } });
  const serviceId = crypto.randomUUID();
  await owner.items.create({ id: serviceId, name: "Past Orders test service", type: "service", showInOnlineStore: true, salePricePaise: 12500 });
  const shopper = connect(null);
  const credentials = { phone: phone(), password: "Disposable shopper password" };
  const { accessToken } = await shopper.storefront.register(realSlug, credentials);
  const checkout = { shipping, paymentMethod: "cod" as const, lines: [{ itemId: serviceId, qtyMilli: 1000 }] };
  const { quoteToken } = await shopper.storefront.quote(realSlug, accessToken, checkout);
  const { order } = await shopper.storefront.submit(realSlug, accessToken, { ...checkout, quoteToken, mutationId: crypto.randomUUID() });
  const historyPath = `/store/${realSlug}/account/past-orders`;

  const otherAccount = { ...credentials, phone: phone() };
  await shopper.storefront.register(realSlug, otherAccount);
  await page.goto(historyPath);
  await signInForOrders(page, otherAccount);
  await expect(page.getByText("No orders yet.", { exact: true })).toBeVisible();

  const freshContext = await browser.newContext({ viewport: { width: 390, height: 620 } });
  try {
    const freshPage = await freshContext.newPage();
    await freshPage.goto(origin + historyPath);
    await signInForOrders(freshPage, credentials);
    const heading = freshPage.getByRole("heading", { name: `Order #${order.quotationNumber}`, exact: true });
    await expect(heading).toBeVisible();
    await freshPage.reload();
    await expect(heading).toBeVisible();
    await freshPage.getByRole("button", { name: "Order Details", exact: true }).click();
    await expect(freshPage.getByRole("dialog", { name: "Order details", exact: true })).toContainText("Status: open");
  } finally {
    await freshContext.close();
  }
});

test("changed checkout requires a fresh explicit payment review and UPI instructions never indicate paid", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 620 });
  const state = await fixture(page);
  state.control.changedOrder = true;
  await state.checkout(false);
  await page.getByRole("radio", { name: "Pay with UPI", exact: true }).check();
  await page.getByRole("button", { name: "Confirm Order", exact: true }).click();
  await expect(
    page.getByText("Checkout terms changed. Review and select payment again.", { exact: true }),
  ).toBeVisible();
  expect(state.orderPosts).toHaveLength(1);
  await expect(page.getByRole("radio", { name: "Pay with UPI", exact: true })).not.toBeChecked();
  await page.getByRole("radio", { name: "Pay with UPI", exact: true }).check();
  await page.getByRole("button", { name: "Confirm Order", exact: true }).click();
  await expect(page.getByText("UPI · receipt unconfirmed", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "UPI payment QR", exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
  await page.screenshot({ path: info.outputPath("upi-mobile.png") });
  expect(state.orderPosts).toHaveLength(2);
  expect(state.orderPosts[1]!.quoteToken).not.toBe(state.orderPosts[0]!.quoteToken);
});

test("public catalogue uses server search and paging; unavailable stores never fall back to demo data", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.goto(shop);
  await page.screenshot({ path: test.info().outputPath("storefront-refresh.png") });
  await page.getByRole("button", { name: "Load more items", exact: true }).click();
  await expect(page.getByRole("button", { name: "Load more items", exact: true })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search items", exact: true }).fill("Online");
  await expect.poll(() => state.calls.some((call) => call.path.includes("q=Online"))).toBe(true);
  state.control.unavailable = true;
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Store unavailable");
  await expect(page.getByRole("button", { name: "+ ADD", exact: true })).toHaveCount(0);
});

test("conversion seeds original price and delivery, requires review, and posts only the exact source-linked invoice", async ({
  page,
}) => {
  const state = await fixture(page);
  await state.conversion();
  await expect(
    page.getByRole("textbox", { name: "Price per item for Online service", exact: true }),
  ).toHaveValue("100.00");
  await page.getByRole("button", { name: "+ Add Item", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Add Items to Bill", exact: true });
  await expect(picker.getByRole("button", { name: "Set quantity for Online service", exact: true })).toBeVisible();
  await expect(picker.getByRole("button", { name: "Show 1 item(s) selected", exact: true })).toBeVisible();
  expect(state.calls.some(({ path }) => path.startsWith("/api/inventory/items/search?"))).toBe(true);
  await picker.getByRole("button", { name: "Cancel [ESC]", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "+ Add / Split Payment", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Open Preview Mode");
  expect(state.posts).toHaveLength(0);
  await page.getByRole("tab", { name: "Preview Mode", exact: true }).click();
  await expect(page.getByLabel("Invoice preview")).toContainText("₹129.80");
  await page
    .getByRole("checkbox", { name: "I reviewed the original and proposed invoice", exact: true })
    .check();
  await page.getByRole("button", { name: "Save", exact: true }).evaluate((el) => {
    for (let i = 0; i < 3; i++) (el as HTMLButtonElement).click();
  });
  await expect(page).toHaveURL(/sales_invoice\/view\//);
  expect(state.posts).toHaveLength(1);
  expect(state.posts[0]!.baseVersion).toBe(1);
  expect(state.posts[0]!.reviewToken).toBe("synthetic-invoice-review-token");
  expect(state.posts[0]!.invoice).toEqual(state.previews[0]!.invoice);
  expect(state.posts[0]!.invoice.partyId).toBe(state.id);
  expect(state.posts[0]!.invoice.payments).toEqual([]);
  expect(state.posts[0]!.invoice.additionalCharges).toEqual([state.quote.deliveryCharge]);
  expect(
    state.requests.some((call) => call.method === "POST" && call.path === "/api/transactions"),
  ).toBe(false);
});

test("lost conversion response survives reload and replays one original linked request", async ({
  page,
}) => {
  const state = await fixture(page);
  state.control.lostInvoice = true;
  await state.conversion();
  await page.getByRole("tab", { name: "Preview Mode", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "I reviewed the original and proposed invoice", exact: true })
    .check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Save result is unconfirmed/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Retry original action", exact: true }).click();
  await expect(
    page.getByText("This order is already invoiced or cancelled.", { exact: true }),
  ).toBeVisible();
  expect(state.posts).toHaveLength(2);
  expect(state.posts[1]).toEqual(state.posts[0]);
  expect(state.previews).toHaveLength(1);
});

test("owner cancellation validates a reason and retains the cancelled quotation; Delete stays separate", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.goto("/app/home/vouchers/quotation/view/" + orderId);
  const share = page.getByRole("button", { name: "Share", exact: true });
  await share.click();
  const shareOptions = page.getByRole("group", { name: "Share options", exact: true });
  await expect(shareOptions.getByRole("button", { name: "Copy link", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(share).toBeFocused();
  await page.getByRole("button", { name: "Cancel order", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Cancel order", exact: true });
  await dialog.getByRole("button", { name: "Confirm cancellation", exact: true }).click();
  await expect(dialog.getByRole("textbox", { name: "Reason", exact: true })).toBeFocused();
  await dialog.getByRole("textbox", { name: "Reason", exact: true }).fill("Requested by shopper");
  await dialog.getByRole("button", { name: "Confirm cancellation", exact: true }).evaluate((el) => {
    for (let i = 0; i < 3; i++) (el as HTMLButtonElement).click();
  });
  await expect(page.locator(".oo-status")).toContainText("cancelled");
  expect(state.calls.filter((call) => call.path.endsWith("/cancel"))).toHaveLength(1);
  await page.getByRole("button", { name: "More quotation actions", exact: true }).click();
  const menu = page.getByRole("group", { name: "More quotation actions options", exact: true });
  await expect(menu.getByRole("button", { name: "Edit History", exact: true })).toHaveCSS("display", "flex");
  await menu.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Delete", exact: true })).toContainText(
    "not available yet",
  );
});

test("new conversion preview clears stale approval after a review rejection at a narrow viewport", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 620 });
  const state = await fixture(page);
  state.control.rejectInvoice = true;
  await state.conversion();
  await page.getByRole("tab", { name: "Preview Mode", exact: true }).click();
  const approval = page.getByRole("checkbox", {
    name: "I reviewed the original and proposed invoice",
    exact: true,
  });
  await approval.check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Preview and review again");
  await page.getByRole("tab", { name: "Preview Mode", exact: true }).click();
  await expect(approval).not.toBeChecked();
  expect(state.posts).toHaveLength(1);
  expect(state.previews).toHaveLength(2);
  await page.screenshot({ path: info.outputPath("conversion-mobile.png") });
  await approval.check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/sales_invoice\/view\//);
  expect(state.posts).toHaveLength(2);
  expect(state.posts[1]!.mutationId).not.toBe(state.posts[0]!.mutationId);
});

test("expired shopper sessions retain the cart and credentials exit never submits a password", async ({
  page,
}) => {
  const state = await fixture(page);
  await page.addInitScript(
    ({ slug, itemId, token }) => {
      sessionStorage.setItem(
        "pos.store.live.session.v2:" + slug,
        JSON.stringify({
          accessToken: token,
          phone: "+919000000003",
          expiresAt: "2000-01-01T00:00:00Z",
        }),
      );
      localStorage.setItem(
        "pos.store.live.cart.v2:" + slug,
        JSON.stringify({ lines: [{ itemId, qtyMilli: 1000 }] }),
      );
    },
    { slug, itemId, token },
  );
  await page.goto(shop + "/cart");
  await expect(page.getByRole("heading", { name: "My cart (1 Items)", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Checkout", exact: true }).click();
  const login = page.getByRole("dialog", { name: "Sign in to store", exact: true });
  await login.getByRole("textbox", { name: "Mobile number", exact: true }).fill("9000000003");
  await login.locator('input[name="password"]').fill("Synthetic password");
  await login.getByRole("button", { name: "Close sign in to store", exact: true }).click();
  const prompt = page.getByRole("dialog", { name: "Discard sign-in details?", exact: true });
  await expect(prompt.getByRole("button", { name: "Save Changes", exact: true })).toHaveCount(0);
  await prompt.getByRole("button", { name: "Stay", exact: true }).click();
  await expect(login.locator('input[name="password"]')).toHaveValue("Synthetic password");
  await login.getByRole("button", { name: "Close sign in to store", exact: true }).click();
  await prompt.getByRole("button", { name: "Discard and leave", exact: true }).click();
  await expect(login).toHaveCount(0);
  expect(state.calls.filter((call) => call.path.includes("/auth/"))).toHaveLength(0);
  expect(state.orderPosts).toHaveLength(0);
});

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 620 },
  { width: 684, height: 410 },
]) {
  test(`store sign-in and registration captions stay inline and clear of entered text at ${viewport.width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize(viewport);
    const state = await fixture(page);
    await page.goto(shop + "/account/profile");
    await page.getByRole("button", { name: "Sign in with mobile", exact: true }).click();
    const login = page.getByRole("dialog", { name: "Sign in to store", exact: true });
    const captions = async () =>
      login.locator(".outlined-field-caption").evaluateAll((labels) =>
        labels.map((label) => {
          const range = document.createRange();
          range.selectNodeContents(label.firstChild!);
          const text = range.getBoundingClientRect();
          const star = label.querySelector("em")!.getBoundingClientRect();
          const input = label.parentElement!.querySelector("input")!;
          const field = input.getBoundingClientRect();
          const style = getComputedStyle(input);
          const textTop = field.top + (field.height - Number.parseFloat(style.lineHeight)) / 2;
          return {
            inline:
              Math.abs((star.top + star.bottom) / 2 - (text.top + text.bottom) / 2) < 3 &&
              star.left >= text.right - 1,
            clear: !input.value || label.getBoundingClientRect().bottom <= textTop + 1,
            height: field.height,
          };
        }),
      );
    await expect(login).toBeVisible();
    expect((await captions()).every((caption) => caption.inline && caption.clear)).toBe(true);
    await login.getByRole("textbox", { name: "Mobile number", exact: true }).fill("9000000003");
    await login.locator('input[name="password"]').fill("Synthetic password");
    await login.getByRole("heading").click();
    await page.screenshot({ path: info.outputPath("sign-in.png") });
    for (const caption of await captions()) {
      expect(caption.inline).toBe(true);
      expect(caption.clear).toBe(true);
      expect(caption.height).toBe(42);
    }
    const submit = await login.getByRole("button", { name: "Sign in", exact: true }).boundingBox();
    const last = await login.locator('input[name="password"]').boundingBox();
    expect(submit && last && submit.y - last.y - last.height <= 24).toBeTruthy();
    expect(
      await login.evaluate(
        (dialog) =>
          dialog.getBoundingClientRect().width <= Math.min(420, window.innerWidth - 28) + 1,
      ),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath("sign-in.png") });
    await login.getByRole("button", { name: "Create an account", exact: true }).click();
    const register = page.getByRole("dialog", { name: "Create store account", exact: true });
    await register.locator('input[name="password"]').fill("short");
    await register.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(register.locator('input[name="password"]')).toBeFocused();
    await expect(register.locator('input[name="password"]')).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    const invalid = await register.locator(".outlined-field-caption").evaluateAll((labels) =>
      labels.every((label) => {
        const range = document.createRange();
        range.selectNodeContents(label.firstChild!);
        const text = range.getBoundingClientRect(),
          star = label.querySelector("em")!.getBoundingClientRect();
        return Math.abs((star.top + star.bottom) / 2 - (text.top + text.bottom) / 2) < 3;
      }),
    );
    expect(invalid).toBe(true);
    expect(state.calls.filter((call) => call.path.includes("/auth/"))).toHaveLength(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: info.outputPath("registration-invalid.png") });
  });
}

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 620 },
  { width: 684, height: 410 },
]) {
  test(
    "delivery address keeps its fields above reachable footer actions at " + viewport.width + "px",
    async ({ page }, info) => {
      await page.setViewportSize(viewport);
      const state = await fixture(page);
      await state.checkout(true, true);
      const dialog = page.getByRole("dialog", { name: "Add Delivery Address", exact: true });
      await dialog.getByRole("button", { name: "Save address", exact: true }).click();
      await expect(dialog.getByRole("textbox", { name: "Your name", exact: true })).toBeFocused();
      await dialog.getByRole("textbox", { name: "Your name", exact: true }).fill(shipping.name);
      await dialog.getByRole("combobox", { name: "State", exact: true }).selectOption("27");
      await dialog.getByRole("textbox", { name: "City", exact: true }).fill(shipping.city);
      await dialog.getByRole("textbox", { name: "PIN code", exact: true }).fill("12");
      const address = dialog.getByRole("textbox", { name: "Address details", exact: true });
      await address.fill(shipping.address);
      await address.scrollIntoViewIfNeeded();
      const layout = await dialog.evaluate((modal) => {
        const header = modal.querySelector(".modal-header")!.getBoundingClientRect();
        const scroller = modal.querySelector(".store-profile-fields")!.getBoundingClientRect();
        const footer = modal.querySelector(".store-profile-actions")!.getBoundingClientRect();
        const textarea = modal.querySelector("textarea")!.getBoundingClientRect();
        const buttons = [...modal.querySelectorAll(".store-profile-actions button")].map((button) =>
          button.getBoundingClientRect(),
        );
        const rect = modal.getBoundingClientRect();
        return {
          separate: scroller.bottom <= footer.top && textarea.bottom <= footer.top,
          inside:
            scroller.top >= header.bottom &&
            buttons.every((button) => button.bottom <= rect.bottom - 12),
          aligned: Math.abs(buttons[0]!.top - buttons[1]!.top) < 2,
        };
      });
      expect(layout).toEqual({ separate: true, inside: true, aligned: true });
      await page.screenshot({ path: info.outputPath("address-add.png") });
      await dialog.getByRole("button", { name: "Save address", exact: true }).click();
      await expect(dialog.getByRole("textbox", { name: "PIN code", exact: true })).toBeFocused();
      expect(state.orderPosts).toHaveLength(0);
      await dialog.getByRole("textbox", { name: "PIN code", exact: true }).fill(shipping.pincode);
      await dialog.getByRole("button", { name: "Save address", exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await page
        .locator(".store-address-option")
        .getByRole("button", { name: "Edit", exact: true })
        .click();
      const edit = page.getByRole("dialog", { name: "Edit Delivery Address", exact: true });
      await edit
        .getByRole("textbox", { name: "Address details", exact: true })
        .scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath("address-edit.png") });
      await edit.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(edit).toHaveCount(0);
    },
  );
}

for (const width of [1280, 390])
  test(
    "store details card and empty catalogue remain clear at " + width + "px",
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 800 });
      const state = await fixture(page);
      await page.goto(shop);
      await page.getByRole("button", { name: "Store details", exact: true }).click();
      await expect(page.locator(".store-business-details")).toContainText("Order policy");
      await expect(page.locator(".store-minimum")).toContainText("No minimum");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
      await page.screenshot({ path: info.outputPath("store-details.png") });
      state.publicCatalog.items = [];
      state.publicCatalog.nextOffset = null;
      await page.reload();
      await expect(
        page.getByRole("heading", { name: "No items available yet", exact: true }),
      ).toBeVisible();
      await page.screenshot({ path: info.outputPath("store-empty.png") });
    },
  );

test("search and form fields use one thin green focus boundary", async ({ page }) => {
  await fixture(page);
  await page.goto(shop);
  const search = page.getByRole("searchbox", { name: "Search items", exact: true });
  await search.focus();
  const border = async (locator: import("@playwright/test").Locator) =>
    locator.evaluate((field) => {
      const s = getComputedStyle(field);
      return {
        border: s.borderTopWidth,
        outline: s.outlineStyle,
        shadow: s.boxShadow,
        color: s.borderTopColor,
        green: getComputedStyle(document.documentElement)
          .getPropertyValue("--color-primary")
          .trim(),
        focused: field.matches(":focus"),
        forced: matchMedia("(forced-colors:active)").matches,
        styleCount: document.styleSheets.length,
      };
    });
  let style = await border(search);
  expect(style.border).toBe("1px");
  expect(style).toMatchObject({ outline: "none", shadow: "none" });
  expect(style.shadow).toBe("none");
  await page.screenshot({ path: test.info().outputPath("single-border-search.png") });
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await page.getByRole("button", { name: "Sign in with mobile", exact: true }).click();
  const phone = page
    .getByRole("dialog", { name: "Sign in to store", exact: true })
    .getByRole("textbox", { name: "Mobile number", exact: true });
  await phone.focus();
  style = await border(phone);
  expect(style.border).toBe("1px");
  expect(style.outline).toBe("none");
  expect(style.shadow).toBe("none");
});
