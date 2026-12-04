import { useMemo } from "react";
import { useLocation, useParams } from "react-router-dom";
import {
  storeCartSchema,
  storeSlugSchema,
  pendingStoreOrderSchema,
  liveCheckoutPendingSchema,
  liveShopperSessionSchema,
  type LiveShopperSession,
} from "@pos/contracts";
import { Button, StorefrontView, createLiveStorefront, type StorefrontStorage } from "@pos/ui";
import { createApiClient } from "@pos/api-client";
import { createStorefrontPreview } from "../platform/onlineOrdersPreview";

export default function Storefront() {
  const { slug = "" } = useParams();
  const preview = useLocation().pathname.startsWith("/preview/store/");
  const parsed = storeSlugSchema.safeParse(slug);
  if (!parsed.success) return <p>Store not found.</p>;
  return <ConnectedStorefront key={preview + slug} slug={slug} preview={preview} />;
}
function ConnectedStorefront({ slug, preview }: { slug: string; preview: boolean }) {
  if (!preview) return <LiveStorefront slug={slug} />;
  return <PreviewStorefront slug={slug} />;
}
function PreviewStorefront({ slug }: { slug: string }) {
  const client = useMemo(
    () => ({ ...createStorefrontPreview(slug), basePath: "/preview/store/" + slug }),
    [slug],
  );
  const storage = useMemo<StorefrontStorage>(() => {
    const cartKey = "pos.store.cart.v1:" + slug,
      tokenKey = "pos.store.session.v1:" + slug,
      pendingKey = "pos.store.pending.v1:" + slug;
    let cart: StorefrontStorage["cart"] = [],
      token = "",
      pending: StorefrontStorage["pending"] = null;
    try {
      const result = storeCartSchema.safeParse(JSON.parse(localStorage.getItem(cartKey) ?? "null"));
      if (result.success) cart = result.data.lines;
    } catch {
      /* Continue with an empty cart. */
    }
    try {
      token = sessionStorage.getItem(tokenKey) ?? "";
    } catch {
      /* Login remains usable in this tab. */
    }
    try {
      const result = pendingStoreOrderSchema.safeParse(
        JSON.parse(localStorage.getItem(pendingKey) ?? "null"),
      );
      if (result.success) pending = result.data;
    } catch {
      /* Storage errors are rechecked before order submission. */
    }
    return {
      cart,
      token,
      pending,
      withCheckout: (work) => {
        if (!navigator.locks)
          return Promise.reject(
            new Error("Safe checkout needs a browser with Web Locks on HTTPS or localhost."),
          );
        return navigator.locks.request("pos.store.checkout:" + slug, work);
      },
      savePending: (value) => {
        if (value) {
          const raw = localStorage.getItem(pendingKey);
          const prior = raw ? pendingStoreOrderSchema.parse(JSON.parse(raw)) : null;
          if (prior && prior.request.mutationId !== value.request.mutationId)
            throw new Error(
              "Another checkout is unresolved. Reload to recover the original order before placing another.",
            );
          localStorage.setItem(pendingKey, JSON.stringify(value));
        } else localStorage.removeItem(pendingKey);
      },
      saveCart: (lines) => localStorage.setItem(cartKey, JSON.stringify({ lines })),
      saveToken: (value) => {
        try {
          if (value) sessionStorage.setItem(tokenKey, value);
          else sessionStorage.removeItem(tokenKey);
        } catch {
          /* Session remains in memory until tab closes. */
        }
      },
    };
  }, [slug]);
  return <StorefrontView slug={slug} client={client} storage={storage} />;
}

function LiveStorefront({ slug }: { slug: string }) {
  const runtime = useMemo(() => {
    try {
      const cartKey = "pos.store.live.cart.v2:" + slug,
        sessionKey = "pos.store.live.session.v2:" + slug,
        pendingKey = "pos.store.live.pending.v2:" + slug;
      let current: LiveShopperSession | null = null;
      const rawSession = sessionStorage.getItem(sessionKey);
      if (rawSession) {
        const parsed = liveShopperSessionSchema.safeParse(JSON.parse(rawSession));
        if (parsed.success && Date.parse(parsed.data.expiresAt) > Date.now()) current = parsed.data;
        else sessionStorage.removeItem(sessionKey);
      }
      const saveSession = (value: LiveShopperSession | null) => {
        if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value));
        else sessionStorage.removeItem(sessionKey);
        current = value;
      };
      const api = createApiClient({
        baseUrl: import.meta.env.VITE_API_URL || "/api",
        tokens: {
          getAccessToken: async () => null,
          getRefreshToken: async () => null,
          saveTokens: async () => {},
          clearTokens: async () => {},
        },
        fetch: (url, init) =>
          fetch(url, {
            ...init,
            credentials: "omit",
            signal: init?.signal ?? AbortSignal.timeout(20_000),
          }),
      });
      const client = createLiveStorefront(api, slug, { read: () => current, save: saveSession });
      const raw = localStorage.getItem(pendingKey);
      const pending = raw ? liveCheckoutPendingSchema.parse(JSON.parse(raw)) : null;
      const rawCart = localStorage.getItem(cartKey);
      const cart = storeCartSchema.safeParse(rawCart ? JSON.parse(rawCart) : null);
      const storage: StorefrontStorage = {
        cart: cart.success ? cart.data.lines : [],
        token: current?.accessToken ?? "",
        pending,
        withCheckout: (work) => {
          if (!navigator.locks)
            return Promise.reject(
              new Error("Safe checkout requires Web Locks on HTTPS or localhost."),
            );
          return navigator.locks.request("pos.store.live.checkout.v2:" + slug, work);
        },
        savePending: (value) => {
          if (value) {
            const input = liveCheckoutPendingSchema.parse(value);
            const raw = localStorage.getItem(pendingKey);
            const prior = raw ? liveCheckoutPendingSchema.parse(JSON.parse(raw)) : null;
            if (prior && JSON.stringify(prior) !== JSON.stringify(input))
              throw new Error(
                "Another checkout is unresolved. Reload and recover its original request.",
              );
            localStorage.setItem(pendingKey, JSON.stringify(input));
          } else localStorage.removeItem(pendingKey);
        },
        saveCart: (lines) => localStorage.setItem(cartKey, JSON.stringify({ lines })),
        saveToken: (token) => {
          if (!token) saveSession(null);
          else if (token !== current?.accessToken)
            throw new Error("Store session does not match the signed-in account.");
        },
      };
      return { client, storage, error: "" };
    } catch (failure) {
      return {
        error:
          "Could not safely restore store data. Keep browser data intact. " +
          (failure instanceof Error ? failure.message : "Storage unavailable."),
      };
    }
  }, [slug]);
  if (!runtime.client || !runtime.storage)
    return (
      <main className="store-shell">
        <p role="alert">{runtime.error}</p>
        <Button onClick={() => window.location.reload()}>Retry</Button>
      </main>
    );
  return <StorefrontView slug={slug} client={runtime.client} storage={runtime.storage} />;
}
