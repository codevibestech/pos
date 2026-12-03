import {
  defaultStoreSettings,
  onlineStorePreviewCollectionSchema,
  onlineOrdersQuerySchema,
  saveStoreSettingsSchema,
  shopperOrdersQuerySchema,
  shopperProfileSchema,
  storeCartSchema,
  storeOtpRequestSchema,
  storeOtpVerifySchema,
  placeStoreOrderSchema,
  publicStoreResponseSchema,
  deleteOnlineOrderPreviewSchema,
  type OnlineStorePreviewState,
  type StoreQuote,
  type StoreCart,
  type OnlineOrdersQuery,
} from "@pos/contracts";
import { calculateStorefrontQuote } from "@pos/domain";
import type { OnlineOrdersIntegration, StorefrontIntegration } from "./integration.ts";
import { uuidv7 } from "uuidv7";

// This adapter is only a local UI demo. It makes no HTTP requests, sends no SMS,
// and must be replaced with reviewed integration before accepting real orders.
export const ONLINE_STORE_PREVIEW_STORAGE_KEY = "pos.online-store.ui-preview.v1";
export function createOnlineOrdersPreview(storage: {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  observe?: (listener: () => void) => () => void;
}) {
  const key = ONLINE_STORE_PREVIEW_STORAGE_KEY;
  const challenges = new Map<
    string,
    { slug: string; phone: string; expires: number; attempts: number }
  >();
  const uid = uuidv7;
  function read() {
    return onlineStorePreviewCollectionSchema.parse(JSON.parse(storage.getItem(key) ?? "[]"));
  }
  function write(all: OnlineStorePreviewState[]) {
    storage.setItem(key, JSON.stringify(all));
  }
  function seed(businessId: string, name: string, slug: string): OnlineStorePreviewState {
    const items = [
      { name: "baggy jeans", price: 24900 },
      { name: "bread", price: 1500 },
      { name: "bt -58", price: 200000 },
      { name: "trouser", price: 49900 },
    ].map((item, index) => ({
      id: `01942fbd-8651-7000-8000-00000000000${index + 1}`,
      name: item.name,
      description: null,
      unit: "PCS",
      categoryId: null,
      categoryName: null,
      pricePaise: item.price,
      mrpPaise: [29900, 2000, 220000, 59900][index]!,
      wholesalePricePaise: [22900, 1400, 190000, 44900][index]!,
      gstRateBp: index === 2 ? 150 : 0,
      cessRateBp: 0,
      priceIsInclusive: true,
      availableQtyMilli: 10000,
    }));
    return {
      businessId,
      name,
      settings: { version: 1, values: { ...defaultStoreSettings(slug), enabled: true } },
      items,
      orders: [],
      shoppers: {},
      sessions: {},
      placements: {},
      deletedOrders: {},
    };
  }
  function findStore(slug: string) {
    const all = read();
    let store = all.find((s) => s.settings.values.slug === slug);
    if (!store && slug === "balaji_pos_barelly") {
      store = seed("demo", "BALAJI POS ( BARELLY)", slug);
      all.push(store);
      write(all);
    }
    if (!store)
      throw new Error("This preview store was not found. Open the store link from Online Orders.");
    return { all, store };
  }
  function open(slug: string) {
    const result = findStore(slug);
    if (!result.store.settings.values.enabled) throw new Error("This store is currently closed.");
    return result;
  }
  function quote(store: OnlineStorePreviewState, input: StoreCart): StoreQuote {
    const cart = storeCartSchema.parse(input),
      values = store.settings.values;
    return calculateStorefrontQuote(
      cart.lines.map((line) => {
        const item = store.items.find((item) => item.id === line.itemId);
        if (!item) throw new Error("An item is no longer available. Remove it from the cart.");
        if (
          values.stockOnly &&
          item.availableQtyMilli !== null &&
          line.qtyMilli > item.availableQtyMilli
        )
          throw new Error("Requested quantity exceeds available stock for " + item.name);
        return {
          ...line,
          name: item.name,
          unit: item.unit,
          ratePaise: item.pricePaise,
          gstRateBp: item.gstRateBp,
          cessRateBp: item.cessRateBp,
          rateIsInclusive: item.priceIsInclusive,
        };
      }),
      values,
    );
  }
  function session(store: OnlineStorePreviewState, token: string) {
    const s = store.sessions[token];
    if (!s || Date.parse(s.expiresAt) < Date.now())
      throw Object.assign(new Error("Your demo session expired. Sign in again."), { status: 401 });
    return s;
  }
  function pageOrders(orders: OnlineStorePreviewState["orders"], input: OnlineOrdersQuery = {}) {
    const q = onlineOrdersQuerySchema.parse(input);
    const filtered = orders
      .filter(
        (order) =>
          (!q.search ||
            order.recipient.name.toLocaleLowerCase().includes(q.search.toLocaleLowerCase()) ||
            String(order.number) === q.search) &&
          (!q.startDate || order.createdAt.slice(0, 10) >= q.startDate) &&
          (!q.endDate || order.createdAt.slice(0, 10) <= q.endDate),
      )
      .sort((a, b) =>
        q.sort === "asc"
          ? a.createdAt.localeCompare(b.createdAt)
          : b.createdAt.localeCompare(a.createdAt),
      );
    return {
      orders: filtered.slice((q.page - 1) * q.perPage, q.page * q.perPage),
      total: filtered.length,
      page: q.page,
      perPage: q.perPage,
    };
  }
  function createMerchantOrdersPreview(businessId: string, name: string): OnlineOrdersIntegration {
    const current = () => {
      const all = read();
      let store = all.find((s) => s.businessId === businessId);
      if (!store) {
        const base = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 56).replace(/_+$/g, "");
        const stem = base.length >= 3 ? base : "store_" + base;
        let slug = stem, suffix = 2;
        while (all.some((entry) => entry.settings.values.slug === slug)) slug = stem + "_" + suffix++;
        store = seed(businessId, name, slug);
        if (businessId !== "demo") store.settings = { version: 0, values: defaultStoreSettings(slug) };
        all.push(store);
        write(all);
      }
      if (store.name !== name) {
        store.name = name;
        write(all);
      }
      const legacySlug = "store-" + businessId.toLowerCase().replace(/[^a-z0-9-]/g, "");
      if (businessId !== "demo" && (store.settings.values.slug === legacySlug || store.settings.values.slug === "balaji_pos_barelly")) {
        const base = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 56).replace(/_+$/g, "");
        const stem = base.length >= 3 ? base : "store_" + base;
        let slug = stem, suffix = 2;
        while (all.some((entry) => entry.businessId !== businessId && entry.settings.values.slug === slug)) slug = stem + "_" + suffix++;
        store.settings.values.slug = slug;
        write(all);
      }
      return { all, store };
    };
    return {
      settings: async () => current().store.settings,
      saveSettings: async (input) => {
        const request = saveStoreSettingsSchema.parse(input);
        const { all, store } = current();
        if (store.settings.version !== request.baseVersion)
          throw new Error("Preview settings changed in another tab. Reload to continue.");
        if (
          all.some(
            (s) => s.businessId !== businessId && s.settings.values.slug === request.values.slug,
          )
        )
          throw new Error("That demo store URL is already in use.");
        store.settings = { version: store.settings.version + 1, values: request.values };
        write(all);
        return store.settings;
      },
      orders: async (input) => {
        const { store } = current();
        return pageOrders(
          store.orders.filter((order) => !store.deletedOrders[order.id]),
          input,
        );
      },
      order: async (id) => {
        const { store } = current();
        const order = store.orders.find((order) => order.id === id && !store.deletedOrders[id]);
        if (!order) throw new Error("Demo order not found");
        return { order };
      },
      history: async (id) => {
        const { store } = current();
        const order = store.orders.find((order) => order.id === id);
        if (!order) throw new Error("Demo quotation not found");
        const deletion = store.deletedOrders[id];
        return {
          order,
          deleted: !!deletion,
          entries: [
            {
              id: order.id + ":created",
              version: "1.0",
              at: order.createdAt,
              actorName: "Store customer",
              action: "created" as const,
            },
            ...(deletion
              ? [
                  {
                    id: order.id + ":deleted",
                    version: "2.0",
                    at: deletion.at,
                    actorName: deletion.actorName,
                    action: "deleted" as const,
                  },
                ]
              : []),
          ],
        };
      },
      deleteOrder: async (input) => {
        const request = deleteOnlineOrderPreviewSchema.parse(input),
          { all, store } = current();
        if (!store.orders.some((order) => order.id === request.id))
          throw new Error("Demo quotation not found");
        if (
          Object.entries(store.deletedOrders).some(
            ([id, entry]) => id !== request.id && entry.mutationId === request.mutationId,
          )
        )
          throw new Error("Delete action already used for another quotation");
        if (store.deletedOrders[request.id]) return;
        store.deletedOrders[request.id] = {
          mutationId: request.mutationId,
          at: new Date().toISOString(),
          actorName: "You (local preview)",
        };
        write(all);
      },
    };
  }
  function createStorefrontPreview(slug: string): StorefrontIntegration {
    return {
      ...(storage.observe ? { observe: storage.observe } : {}),
      catalogue: async () => {
        const { store } = open(slug),
          v = store.settings.values;
        return publicStoreResponseSchema.parse({
          ...v,
          name: store.name,
          phone: v.hidePhone ? null : v.phone,
          mockOtp: true,
          items: store.items
            .filter((i) => !v.hideOutOfStock || (i.availableQtyMilli ?? 0) > 0)
            .map((i) => ({
              ...i,
              mrpPaise: v.showMrp ? i.mrpPaise : null,
              wholesalePricePaise: v.showWholesale ? i.wholesalePricePaise : null,
              availableQtyMilli: v.stockOnly ? i.availableQtyMilli : null,
            })),
        });
      },
      requestOtp: async (input) => {
        const phone = storeOtpRequestSchema.parse({ phone: input }).phone;
        open(slug);
        const challengeId = uid(),
          expires = Date.now() + 300000;
        challenges.set(challengeId, { slug, phone, expires, attempts: 0 });
        return {
          challengeId,
          expiresAt: new Date(expires).toISOString(),
          retryAfterSeconds: 60,
          mock: true,
        };
      },
      verifyOtp: async (challengeId, code) => {
        storeOtpVerifySchema.parse({ challengeId, code });
        const c = challenges.get(challengeId);
        if (!c || c.slug !== slug || c.expires < Date.now() || c.attempts >= 5)
          throw new Error("Demo code expired. Request a new code.");
        c.attempts++;
        if (code !== "123456") throw new Error("Incorrect demo OTP. Use 123456.");
        challenges.delete(challengeId);
        const { all, store } = open(slug);
        const token = uid(),
          expiresAt = new Date(Date.now() + 86400000).toISOString();
        store.sessions[token] = { phone: c.phone, expiresAt };
        store.shoppers[c.phone] ??= { profile: null };
        write(all);
        return { token, expiresAt };
      },
      quote: async (cart) => quote(open(slug).store, cart),
      profile: async (token) => {
        const { store } = findStore(slug),
          s = session(store, token);
        return { phone: s.phone, profile: store.shoppers[s.phone]?.profile ?? null };
      },
      saveProfile: async (token, _mutationId, input) => {
        const { all, store } = findStore(slug),
          s = session(store, token);
        const profile = shopperProfileSchema.parse(input);
        store.shoppers[s.phone] = { profile };
        write(all);
        return { phone: s.phone, profile };
      },
      place: async (token, input) => {
        const request = placeStoreOrderSchema.parse(input),
          { all, store } = open(slug),
          s = session(store, token);
        const prior = store.placements[request.mutationId];
        if (prior) {
          if (prior.phone !== s.phone || JSON.stringify(prior.request) !== JSON.stringify(request))
            throw new Error("This demo checkout was already used.");
          return { order: prior.order };
        }
        const profile = store.shoppers[s.phone]?.profile;
        if (!profile) throw new Error("Save your delivery details first.");
        if (!store.settings.values.cashOnDelivery)
          throw new Error("Cash on Delivery is unavailable.");
        const current = quote(store, request.cart);
        if (JSON.stringify(current) !== JSON.stringify(request.expectedQuote))
          throw Object.assign(
            new Error("Preview prices changed. Review the cart and confirm again."),
            { status: 409 },
          );
        const order = {
          id: request.id,
          number: store.orders.length + 1,
          createdAt: new Date().toISOString(),
          status: "open" as const,
          payment: request.payment,
          phone: s.phone,
          recipient: profile,
          quote: current,
        };
        store.orders.push(order);
        store.placements[request.mutationId] = { phone: s.phone, request, order };
        write(all);
        return { order };
      },
      orders: async (token, input) => {
        const { store } = findStore(slug),
          s = session(store, token);
        const page = pageOrders(
          store.orders.filter((order) => order.phone === s.phone && !store.deletedOrders[order.id]),
          shopperOrdersQuerySchema.parse(input ?? {}),
        );
        return {
          ...page,
          orders: page.orders.map(({ id, number, createdAt, status, payment, quote }) => ({
            id, number, createdAt, status, payment,
            itemCount: quote.lines.length,
            totalPaise: quote.totalPaise,
          })),
        };
      },
      order: async (token, id) => {
        const { store } = findStore(slug),
          s = session(store, token);
        const order = store.orders.find((order) => order.id === id && order.phone === s.phone && !store.deletedOrders[id]);
        if (!order) throw new Error("Demo order not found");
        return { order };
      },
      logout: async (token) => {
        const { all, store } = findStore(slug);
        delete store.sessions[token];
        write(all);
      },
    };
  }
  return { merchant: createMerchantOrdersPreview, storefront: createStorefrontPreview };
}
