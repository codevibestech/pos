import { onlineStoreSlugSchema } from "./online-store.ts";
import { uuidSchema } from "./primitives.ts";

/** Relative router paths and base paths used by Express, docs and clients. */
export const apiRoutes = {
  staff: {
    base: "/staff",
    collection: "/",
    member: "/:staffId",
    attendance: "/:staffId/attendance",
    day: "/:staffId/attendance/:date",
    settings: "/attendance-settings",
    daily: "/daily-attendance",
  },
  ops: { base: "", health: "/health" },
  auth: {
    base: "/auth",
    config: "/config",
    register: "/register",
    registrationOtp: "/register/otp/request",
    login: "/login",
    otpRequest: "/otp/request",
    otpVerify: "/otp/verify",
    refresh: "/refresh",
    switchBusiness: "/switch-business",
    logout: "/logout",
    offlineGrant: "/offline-grant",
  },
  account: { base: "/account", businesses: "/businesses", me: "/me", profile: "/profile" },
  businesses: {
    base: "/businesses",
    current: "/current",
    catalogs: "/catalogs",
    itemSettings: "/current/item-settings",
    onlineStore: "/current/online-store",
    invoiceSettings: "/current/invoice-settings",
    invoiceSettingsCatalogs: "/invoice-settings/catalogs",
  },
  manageUsers: {
    base: "/businesses/current",
    users: "/users",
    self: "/user-membership",
    member: "/users/:id",
    revoke: "/users/:id/revoke",
    roles: "/user-roles",
    summary: "/user-management-summary",
    invitations: "/user-invitations",
    resend: "/user-invitations/:id/resend",
    cancel: "/user-invitations/:id/cancel",
    activities: "/user-activities",
    activityStats: "/user-activities/stats",
  },
  accountInvitations: { base: "/account/user-invitations", accept: "/:id/accept" },
  items: {
    pricing: "/:id/pricing",
    partyPrice: "/:id/pricing/parties/:partyId",
    base: "/items",
    collection: "/",
    byId: "/:id",
    restore: "/:id/restore",
    activity: "/:id/activity",
    categories: "/categories",
    category: "/categories/:id",
  },
  inventory: {
    base: "/inventory",
    catalog: "/items",
    search: "/items/search",
    godowns: "/godowns",
    godown: "/godowns/:id",
    serials: "/serials",
    batches: "/batches",
    balances: "/balances",
    history: "/movements",
    opening: "/opening-stock",
    adjustment: "/adjustments",
    transfer: "/transfers",
  },
  bankAccounts: {
    base: "/bank-accounts",
    collection: "/",
    byId: "/:id",
    archive: "/:id/archive",
    restore: "/:id/restore",
    paymentQr: "/:id/payment-qr",
  },
  parties: {
    base: "/parties",
    collection: "/",
    summary: "/summary",
    byId: "/:id",
    archive: "/:id/archive",
    restore: "/:id/restore",
    bankDetails: "/:id/bank-details",
    openingEntry: "/:id/opening-entry",
    balance: "/:id/balance",
    ledger: "/:id/ledger",
  },
  partyCategories: {
    base: "/parties/categories",
    collection: "/",
    byId: "/:id",
    archive: "/:id/archive",
    restore: "/:id/restore",
  },
  partyCustomFields: {
    base: "/parties/custom-fields",
    collection: "/",
    byId: "/:id",
    archive: "/:id/archive",
    restore: "/:id/restore",
  },
  reports: { base: "/reports", outstanding: "/outstanding", ageing: "/ageing" },
  transactions: {
    preview: "/preview",
    base: "/transactions",
    collection: "/",
    byId: "/:id",
    returns: "/returns",
    payments: "/payments",
    cancel: "/:id/cancel",
    allocations: "/:id/allocations",
    revisions: "/:id/revisions",
  },
  storefronts: {
    base: "/storefronts",
    catalog: "/:slug/catalog",
    register: "/:slug/auth/register",
    login: "/:slug/auth/login",
    profile: "/:slug/profile",
    quote: "/:slug/checkout/quote",
    orders: "/:slug/orders",
    order: "/:slug/orders/:id",
  },
  onlineOrders: {
    base: "/online-orders",
    collection: "/",
    byId: "/:id",
    cancel: "/:id/cancel",
    invoicePreview: "/:id/invoice-preview",
    invoice: "/:id/invoice",
  },
  quotations: {
    base: "/quotations",
    collection: "/",
    byId: "/:quotationId",
    cancel: "/:quotationId/cancel",
    convert: "/:quotationId/convert",
  },
  cashBank: {
    base: "/cash-bank",
    summary: "/summary",
    statement: "/statement",
    entries: "/entries",
  },
  sync: { base: "/sync", pull: "/pull", downloads: '/downloads', downloadPage: '/downloads/:downloadId/pages', push: '/push', command: '/commands/:mutationId' },
} as const;

export function apiPath<T extends { base: string }>(
  routes: T,
  key: Exclude<keyof T, "base">,
): string {
  const relative = String(routes[key]);
  return routes.base + (relative === "/" ? "" : relative);
}
export function openApiPath<T extends { base: string }>(
  routes: T,
  key: Exclude<keyof T, "base">,
): string {
  return apiPath(routes, key).replace(/:([a-zA-Z][a-zA-Z0-9_]*)/g, "{$1}");
}

export function storefrontPath(
  operation: Exclude<keyof typeof apiRoutes.storefronts, "base">,
  slug: string,
  orderId?: string,
): string {
  const path = apiPath(apiRoutes.storefronts, operation).replace(
    ":slug",
    encodeURIComponent(onlineStoreSlugSchema.parse(slug)),
  );
  return operation === "order"
    ? path.replace(":id", encodeURIComponent(uuidSchema.parse(orderId)))
    : path;
}

export function storefrontCatalogPath(slug: string): string {
  return storefrontPath("catalog", slug);
}

export function onlineOrderPath(
  operation: "byId" | "cancel" | "invoicePreview" | "invoice",
  id: string,
): string {
  return apiPath(apiRoutes.onlineOrders, operation).replace(
    ":id",
    encodeURIComponent(uuidSchema.parse(id)),
  );
}

export function itemPath(id: string, operation: "byId" | "restore" | "activity" = "byId"): string {
  return apiPath(apiRoutes.items, operation).replace(
    ":id",
    encodeURIComponent(uuidSchema.parse(id)),
  );
}

export function bankAccountPath(
  id: string,
  operation: "byId" | "archive" | "restore" | "paymentQr" = "byId",
): string {
  return apiPath(apiRoutes.bankAccounts, operation).replace(
    ":id",
    encodeURIComponent(uuidSchema.parse(id)),
  );
}

export function userManagementPath(
  operation: Exclude<keyof typeof apiRoutes.manageUsers, "base">,
  id?: string,
): string {
  const path = apiPath(apiRoutes.manageUsers, operation);
  return path.includes(":id")
    ? path.replace(":id", encodeURIComponent(uuidSchema.parse(id)))
    : path;
}
export function acceptInvitationPath(id: string): string {
  return apiPath(apiRoutes.accountInvitations, "accept").replace(
    ":id",
    encodeURIComponent(uuidSchema.parse(id)),
  );
}

export function partyPath(
  id: string,
  operation:
    "byId" | "archive" | "restore" | "bankDetails" | "openingEntry" | "balance" | "ledger" = "byId",
): string {
  return apiPath(apiRoutes.parties, operation).replace(
    ":id",
    encodeURIComponent(uuidSchema.parse(id)),
  );
}

export function partyDefinitionPath(
  routes: typeof apiRoutes.partyCategories | typeof apiRoutes.partyCustomFields,
  operation: "byId" | "archive" | "restore",
  id: string,
): string {
  return apiPath(routes, operation).replace(":id", encodeURIComponent(uuidSchema.parse(id)));
}

export function transactionPath(
  id: string,
  operation: "byId" | "cancel" | "allocations" | "revisions" = "byId",
): string {
  return apiPath(apiRoutes.transactions, operation).replace(
    ":id",
    encodeURIComponent(uuidSchema.parse(id)),
  );
}

export function godownPath(id: string): string {
  return apiPath(apiRoutes.inventory, "godown").replace(
    ":id",
    encodeURIComponent(uuidSchema.parse(id)),
  );
}

export function itemCategoryPath(id: string): string {
  return apiPath(apiRoutes.items, "category").replace(
    ":id",
    encodeURIComponent(uuidSchema.parse(id)),
  );
}

export function staffPath(
  operation: "member" | "attendance" | "day",
  staffId: string,
  date?: string,
): string {
  return apiPath(apiRoutes.staff, operation)
    .replace(":staffId", encodeURIComponent(uuidSchema.parse(staffId)))
    .replace(":date", encodeURIComponent(date ?? ""));
}

export function quotationPath(id: string, operation: "byId" | "cancel" | "convert" = "byId"): string {
  return apiPath(apiRoutes.quotations, operation).replace(":quotationId", encodeURIComponent(uuidSchema.parse(id)));
}
