import { useMemo } from "react";
import { useParams } from "react-router-dom";
import { storeCartSchema, storeSlugSchema, pendingStoreOrderSchema } from "@pos/contracts";
import { StorefrontView, type StorefrontStorage } from "@pos/ui";
import { createStorefrontPreview } from "../platform/onlineOrdersPreview";

export default function Storefront() {
  const { slug = "" } = useParams();
  const parsed = storeSlugSchema.safeParse(slug);
  if (!parsed.success) return <p>Store not found.</p>;
  return <ConnectedStorefront key={slug} slug={slug} />;
}
function ConnectedStorefront({ slug }: { slug: string }) {
  const client = useMemo(() => createStorefrontPreview(slug), [slug]);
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
