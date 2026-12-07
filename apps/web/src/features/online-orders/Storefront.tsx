import { useMemo } from "react";
import { useLocation, useParams } from "react-router-dom";
import { storeSlugSchema } from "@pos/contracts";
import { Button, StorefrontView } from "@pos/ui";
import { createStorefrontPreview } from "./onlineOrdersPreview.ts";
import { createLiveStorefrontRuntime, createPreviewStorefrontStorage } from "./storefrontRuntime.ts";

export default function Storefront() {
  const { slug = "" } = useParams();
  const preview = useLocation().pathname.startsWith("/preview/store/");
  const parsed = storeSlugSchema.safeParse(slug);
  if (!parsed.success) return <p>Store not found.</p>;
  return preview ? <PreviewStorefront key={slug} slug={slug} /> : <LiveStorefront key={slug} slug={slug} />;
}

function PreviewStorefront({ slug }: { slug: string }) {
  const client = useMemo(
    () => ({ ...createStorefrontPreview(slug), basePath: "/preview/store/" + slug }),
    [slug],
  );
  const storage = useMemo(() => createPreviewStorefrontStorage(slug), [slug]);
  return <StorefrontView slug={slug} client={client} storage={storage} />;
}

function LiveStorefront({ slug }: { slug: string }) {
  const runtime = useMemo(() => createLiveStorefrontRuntime(slug), [slug]);
  if (!runtime.client || !runtime.storage)
    return (
      <main className="store-shell">
        <p role="alert">{runtime.error}</p>
        <Button onClick={() => window.location.reload()}>Retry</Button>
      </main>
    );
  return <StorefrontView slug={slug} client={runtime.client} storage={runtime.storage} />;
}
