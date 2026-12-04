import { ApiError, deduplicateRead, type createApiClient } from "@pos/api-client";
import {
  defaultStoreSettings,
  normalizeLoginPhone,
  onlineShippingSchema,
  onlineShopperProfileSchema,
  shopperLoginSchema,
  shopperRegisterSchema,
  onlineCheckoutReviewKey,
  type StoreQuote,
  type OnlineOrderViewModel,
  type LiveShopperSession,
  type PublicStore,
  type OnlineQuote,
  type MerchantOnlineOrdersQuery,
} from "@pos/contracts";
import { calcLine, calculateStorefrontQuote, selectInvoiceSalePrice, sumPaise } from "@pos/domain";
import type { OnlineOrdersIntegration, StorefrontIntegration } from "./integration.ts";

export type OnlineStoreApi = ReturnType<typeof createApiClient>;
type Client = OnlineStoreApi;
export type OnlineOrdersRun = <T>(work: (api: Client) => Promise<T>) => Promise<T>;
type Quote = Awaited<ReturnType<Client["storefront"]["quote"]>>["quote"];
type Detail = Awaited<ReturnType<Client["onlineOrders"]["detail"]>>["order"];
export function displayOnlineQuote(quote: Quote): StoreQuote {
  return {
    lines: quote.lines.map((line) => {
      const tax = calcLine(line, quote.supplyType);
      return {
        ...line,
        taxablePaise: tax.taxablePaise,
        taxPaise: sumPaise([tax.cgstPaise, tax.sgstPaise, tax.igstPaise, tax.cessPaise]),
      };
    }),
    taxablePaise: sumPaise([quote.merchandisePaise, -quote.merchandiseTaxPaise]),
    taxPaise: quote.merchandiseTaxPaise,
    itemsTotalPaise: quote.merchandisePaise,
    deliveryPaise: quote.deliveryPaise,
    totalPaise: quote.totalPaise,
  };
}
export function displayMerchantOrder(order: Detail): OnlineOrderViewModel {
  return {
    id: order.id,
    number: order.quotationNumber,
    createdAt: order.createdAt,
    status: order.status,
    payment: order.paymentMethod === "cod" ? "cash-on-delivery" : "upi",
    phone: order.customerPhone,
    recipient: order.quote.shipping,
    quote: displayOnlineQuote(order.quote),
    totalPaise: order.totalPaise,
    version: order.version,
    expiresOn: order.expiresOn,
    invoiceId: order.invoiceId,
  };
}
const unavailable = (feature: string): never => {
  throw new Error(`${feature} is not available in the current API.`);
};

export function createLiveMerchantOrders(
  read: OnlineOrdersRun,
  write: OnlineOrdersRun,
  scope: string,
  phone: string | null,
  mutations?: {
    settings: Client["onlineStore"]["patch"];
    cancel: (id: string, input: Parameters<Client["onlineOrders"]["cancel"]>[1]) => Promise<void>;
  },
): OnlineOrdersIntegration {
  const storePhone = phone ? normalizeLoginPhone(phone) : null;
  let saved: Awaited<ReturnType<Client["onlineStore"]["current"]>>["onlineStore"] | undefined;
  const mapSettings = (
    saved: Awaited<ReturnType<Client["onlineStore"]["current"]>>["onlineStore"],
  ) => ({
    version: saved.version,
    values: {
      ...defaultStoreSettings(saved.slug ?? "new-store"),
      enabled: saved.published,
      slug: saved.slug ?? "",
      phone: storePhone,
      hidePhone: !saved.values.showBusinessPhone,
      tagline: saved.values.tagline ?? "",
      policy: saved.values.orderPolicy ?? "",
      cashOnDelivery: saved.values.codEnabled,
      branding: false,
      showMrp: false,
      showWholesale: saved.values.wholesaleEnabled,
      upiEnabled: saved.values.upiBankAccountId !== null,
      upiBankAccountId: saved.values.upiBankAccountId,
      deliveryGstRateBp: saved.values.deliveryGstRateBp,
      minimumOrderPaise: saved.values.minOrderPaise,
      deliveryChargePaise: saved.values.deliveryChargePaise,
      freeDeliveryEnabled: saved.values.freeDeliveryFromPaise !== null,
      freeDeliveryMinimumPaise: saved.values.freeDeliveryFromPaise ?? 0,
      stockOnly: saved.values.limitOrdersToStock,
      hideOutOfStock: saved.values.hideOutOfStock,
    },
  });
  const readSettings = deduplicateRead(() => "settings", async () => {
    saved = (await read((api) => api.onlineStore.current())).onlineStore;
    return mapSettings(saved);
  });
  const readOrders = deduplicateRead(
    (query: MerchantOnlineOrdersQuery) => JSON.stringify(query),
    async (query) => {
      const response = await read((api) => api.onlineOrders.list(query));
      return {
        orders: response.orders.map((order) => ({
          id: order.id,
          number: order.quotationNumber,
          createdAt: order.createdAt,
          status: order.status,
          payment: order.paymentMethod === "cod" ? ("cash-on-delivery" as const) : ("upi" as const),
          phone: order.customerPhone,
          recipient: { name: order.customerName },
          totalPaise: order.totalPaise,
          version: order.version,
          invoiceId: order.invoiceId,
          expiresOn: order.expiresOn,
        })),
        total: null,
        hasMore: response.nextOffset !== null,
      };
    },
  );
  return {
    mode: "live",
    scope,
    settings: readSettings,
    saveSettings: async (input) => {
      if (!saved) throw new Error("Reload store settings first.");
      const requestedPhone = input.values.phone ? normalizeLoginPhone(input.values.phone) : null;
      if (requestedPhone !== storePhone) unavailable("Separate store phone editing");
      if (input.values.branding) unavailable("Store branding");
      if (input.values.showMrp) unavailable("MRP display");
      const v = input.values;
      const values = {
        slug: v.slug,
        published: v.enabled,
        showBusinessPhone: !v.hidePhone,
        tagline: v.tagline || null,
        orderPolicy: v.policy || null,
        codEnabled: v.cashOnDelivery,
        upiBankAccountId: v.upiEnabled ? (v.upiBankAccountId ?? null) : null,
        wholesaleEnabled: v.showWholesale,
        minOrderPaise: v.minimumOrderPaise,
        deliveryChargePaise: v.deliveryChargePaise,
        freeDeliveryFromPaise: v.freeDeliveryEnabled ? v.freeDeliveryMinimumPaise : null,
        limitOrdersToStock: v.stockOnly,
        hideOutOfStock: v.hideOutOfStock,
      };
      if (v.upiEnabled && !v.upiBankAccountId)
        throw new Error("Select an active UPI bank account.");
      const baseline = { slug: saved.slug, published: saved.published, ...saved.values };
      const changes = Object.fromEntries(
        Object.entries(values).filter(
          ([key, value]) => baseline[key as keyof typeof baseline] !== value,
        ),
      );
      if (!Object.keys(changes).length) return readSettings();
      const response = await (
        mutations?.settings ?? ((value) => write((api) => api.onlineStore.patch(value)))
      )({ mutationId: input.mutationId, baseVersion: input.baseVersion, changes });
      saved = response.onlineStore;
      return mapSettings(saved);
    },
    orders: async (input = {}) => {
      if (input.sort === "asc") unavailable("Ascending server sorting");
      return readOrders({
        q: input.search || undefined,
        startDate: input.startDate,
        endDate: input.endDate,
        offset: ((input.page ?? 1) - 1) * (input.perPage ?? 25),
        limit: input.perPage ?? 25,
      });
    },
    order: deduplicateRead((id: string) => id, async (id) => ({
      order: displayMerchantOrder((await read((api) => api.onlineOrders.detail(id))).order),
    })),
    history: async () => unavailable("Quotation edit history"),
    deleteOrder: async () => unavailable("Quotation deletion"),
    bankAccounts: deduplicateRead(() => "bank accounts", async () => (
      (await read((api) => api.bankAccounts.list())).bankAccounts
    )),
    cancel: async (id, baseVersion, reason, mutationId) => {
      if (mutations) await mutations.cancel(id, { baseVersion, reason, mutationId });
      else await write((api) => api.onlineOrders.cancel(id, { baseVersion, reason, mutationId }));
    },
  };
}

export function createLiveStorefront(
  api: Client,
  slug: string,
  session: {
    read: () => LiveShopperSession | null;
    save: (value: LiveShopperSession | null) => void;
  },
): StorefrontIntegration {
  let catalogue: PublicStore | null = null;
  const items = new Map<
    string,
    Awaited<ReturnType<Client["onlineStore"]["catalog"]>>["items"][number]
  >();
  const valid = (token?: string) => {
    const s = session.read();
    if (!s || Date.parse(s.expiresAt) <= Date.now()) {
      session.save(null);
      throw new ApiError(401, "unauthorized", "Sign in again to this store.");
    }
    if (token && token !== s.accessToken)
      throw new ApiError(
        401,
        "unauthorized",
        "Sign in with the original store account to continue.",
      );
    return s;
  };
  return {
    mode: "live",
    knownSession: () => session.read(),
    catalogue: async (query) => {
      const result = await api.onlineStore.catalog(slug, { ...query, limit: 30 });
      result.items.forEach((item) => items.set(item.id, item));
      catalogue = {
        name: result.store.name,
        slug: result.store.slug,
        phone: result.store.phone,
        tagline: result.store.tagline ?? "",
        policy: result.store.orderPolicy ?? "",
        minimumOrderPaise: result.store.minOrderPaise,
        deliveryChargePaise: result.store.deliveryChargePaise,
        freeDeliveryEnabled: result.store.freeDeliveryFromPaise !== null,
        freeDeliveryMinimumPaise: result.store.freeDeliveryFromPaise ?? 0,
        cashOnDelivery: result.store.paymentMethods.includes("cod"),
        upiEnabled: result.store.paymentMethods.includes("upi"),
        branding: false,
        stockOnly: result.store.limitOrdersToStock,
        mockOtp: false,
        nextOffset: result.nextOffset,
        categories: result.categories,
        items: result.items.map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description,
          unit: item.unit,
          categoryId: item.category?.id ?? null,
          categoryName: item.category?.name ?? null,
          pricePaise: item.salePricePaise,
          mrpPaise: null,
          wholesalePricePaise: item.wholesale?.pricePaise ?? null,
          wholesaleMinQtyMilli: item.wholesale?.minQtyMilli,
          wholesalePriceIsInclusive: item.wholesale?.priceIncludesTax,
          gstRateBp: item.gstRateBp,
          cessRateBp: item.cessRateBp,
          priceIsInclusive: item.priceIsInclusive,
          availableQtyMilli: null,
          inStock: item.inStock,
        })),
      };
      return catalogue;
    },
    signIn: async (input, register) => {
      const credentials = (register ? shopperRegisterSchema : shopperLoginSchema).parse(input);
      const response = await (register
        ? api.storefront.register(slug, credentials)
        : api.storefront.login(slug, credentials));
      const value = { ...response, phone: credentials.phone };
      session.save(value);
      return value;
    },
    requestOtp: async () => unavailable("OTP login"),
    verifyOtp: async () => unavailable("OTP login"),
    quote: async (cart, context) => {
      if (context) {
        valid(context.token);
        const result = await api.storefront.quote(slug, context.token, {
          ...cart,
          shipping: onlineShippingSchema.parse(context.profile),
          paymentMethod: context.paymentMethod,
        });
        return {
          ...displayOnlineQuote(result.quote),
          review: {
            inputKey: onlineCheckoutReviewKey({
              ...cart,
              shipping: onlineShippingSchema.parse(context.profile),
              paymentMethod: context.paymentMethod,
            }),
            token: result.quoteToken,
            expiresAt: result.expiresAt,
            paymentMethod: context.paymentMethod,
          },
        };
      }
      if (!catalogue) throw new Error("Load the store first.");
      return calculateStorefrontQuote(
        cart.lines.map((line) => {
          const item = items.get(line.itemId);
          if (!item)
            throw new Error(
              "Item details are not loaded. Continue to checkout for current server pricing.",
            );
          const tier = selectInvoiceSalePrice(
            {
              wholesaleEnabled: !!item.wholesale,
              partyPricesEnabled: false,
              partyId: "",
              wholesale: item.wholesale,
              partyPrices: [],
            },
            line.qtyMilli,
          );
          return {
            ...line,
            name: item.name,
            unit: item.unit,
            ratePaise: tier?.pricePaise ?? item.salePricePaise,
            gstRateBp: item.gstRateBp,
            cessRateBp: item.cessRateBp,
            rateIsInclusive: tier?.priceIncludesTax ?? item.priceIsInclusive,
          };
        }),
        catalogue,
      );
    },
    profile: async (token) => {
      valid(token);
      return api.storefront.profile(slug, token);
    },
    saveProfile: async (token, mutationId, profile) => {
      valid(token);
      const saved = await api.storefront.saveProfile(slug, token, {
        mutationId,
        profile: onlineShopperProfileSchema.parse(profile),
      });
      valid(token);
      return saved;
    },
    place: async () => unavailable("Legacy checkout"),
    submitLive: async (token, request) => {
      valid(token);
      const { order } = await api.storefront.submit(slug, token, request);
      return {
        order: {
          id: order.id,
          number: order.quotationNumber,
          createdAt: order.createdAt,
          status: order.status,
          payment: order.paymentMethod === "cod" ? "cash-on-delivery" : "upi",
          phone: valid(token).phone,
          quote: null,
          recipient: null,
          totalPaise: order.totalPaise,
          expiresOn: order.expiresOn,
          version: order.version,
          upi: order.upi,
        },
      };
    },
    order: async (token, id) => {
      valid(token);
      const { order } = await api.storefront.order(slug, token, id);
      return {
        order: {
          id: order.id,
          number: order.quotationNumber,
          createdAt: order.createdAt,
          status: order.status,
          payment: order.paymentMethod === "cod" ? "cash-on-delivery" : "upi",
          phone: valid(token).phone,
          quote: null,
          recipient: null,
          totalPaise: order.totalPaise,
          version: order.version,
          expiresOn: order.expiresOn,
          upi: order.upi,
        },
      };
    },
    orders: async (token, query) => {
      valid(token);
      const page = await api.storefront.orders(slug, token, query);
      return {
        ...page,
        orders: page.orders.map(({ id, quotationNumber, createdAt, status, paymentMethod, itemCount, totalPaise }) => ({
          id,
          number: quotationNumber,
          createdAt,
          status,
          payment: paymentMethod === "cod" ? "cash-on-delivery" : "upi",
          itemCount,
          totalPaise,
        })),
      };
    },
    logout: async () => {
      session.save(null);
    },
  };
}

export function onlineInvoiceSelections(
  quote: OnlineQuote,
  items: import("../inventory/InventoryIntegration.ts").InventoryItem[],
): import("../sales/InvoiceItemPicker.tsx").InvoiceItemSelection[] {
  return quote.lines.map((line) => {
    const item = items.find((item) => item.id === line.itemId);
    if (!item)
      throw new Error(
        "An original order item is unavailable in inventory: " +
          line.name +
          ". Resolve the item before converting this order.",
      );
    return { item, quantity: line.qtyMilli, quantities: {} };
  });
}
