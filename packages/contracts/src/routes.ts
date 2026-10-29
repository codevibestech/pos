import { uuidSchema } from "./primitives.ts";

/** Relative router paths and base paths used by Express, docs and clients. */
export const apiRoutes = {
  ops: { base: "", health: "/health" },
  auth: { base: "/auth", config: "/config", register: "/register", login: "/login", otpRequest: "/otp/request",
    otpVerify: "/otp/verify", refresh: "/refresh", switchBusiness: "/switch-business", logout: "/logout" },
  account: { base: "/account", businesses: "/businesses", me: "/me" },
  businesses: { base: "/businesses", current: "/current", catalogs: "/catalogs" },
  items: { base: "/items", collection: "/", byId: "/:id" },
  sync: { base: "/sync", pull: "/pull" },
} as const;

export function apiPath<T extends { base: string }>(routes: T, key: Exclude<keyof T, "base">): string {
  const relative = String(routes[key]);
  return routes.base + (relative === "/" ? "" : relative);
}
export function openApiPath<T extends { base: string }>(routes: T, key: Exclude<keyof T, "base">): string {
  return apiPath(routes, key).replace(/:([a-zA-Z][a-zA-Z0-9_]*)/g, "{$1}");
}

export function itemPath(id: string): string {
  return apiPath(apiRoutes.items, "byId").replace(":id", encodeURIComponent(uuidSchema.parse(id)));
}
