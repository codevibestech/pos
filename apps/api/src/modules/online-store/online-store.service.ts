import {
  defaultOnlineStoreValues,
  onlineStoreSettingsResponseSchema,
  onlineStoreValuesSchema,
  patchOnlineStoreSchema,
  storefrontCatalogResponseSchema,
  type ItemPricingValues,
  type PatchOnlineStoreInput,
  type storefrontCatalogQuerySchema,
} from "@pos/contracts";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Tx } from "../../db/client.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { businesses } from "../../db/schema/businesses.ts";
import { itemPricing } from "../../db/schema/item-pricing.ts";
import { itemCategories, items } from "../../db/schema/items.ts";
import { stockMovements } from "../../db/schema/ledger.ts";
import { businessOnlineStores } from "../../db/schema/online-store.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";
import { withPublishedStore } from "./storefront-context.ts";
import { readStoreUpiPayee } from "./storefront-payment.ts";

async function readSettings(tx: Tx, businessId: string) {
  const [row] = await tx
    .select()
    .from(businessOnlineStores)
    .where(eq(businessOnlineStores.businessId, businessId));
  return {
    businessId,
    slug: row?.slug ?? null,
    published: row?.published ?? false,
    version: row?.version ?? 0,
    updatedAt: row?.updatedAt.toISOString() ?? null,
    updatedByUserId: row?.updatedByUserId ?? null,
    values: { ...defaultOnlineStoreValues, ...row?.values },
  };
}

export function getOnlineStore(ctx: RequestContext) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    await requireCurrentMember(tx, ctx);
    return onlineStoreSettingsResponseSchema.parse({
      onlineStore: await readSettings(tx, ctx.businessId),
    });
  });
}

export async function patchOnlineStore(ctx: RequestContext, input: PatchOnlineStoreInput) {
  const request = patchOnlineStoreSchema.parse(input);
  try {
    return await writeTenantResource(
      ctx,
      "online-store.patch.v1",
      ctx.businessId,
      request,
      onlineStoreSettingsResponseSchema,
      async (tx) => {
        const current = await readSettings(tx, ctx.businessId);
        if (current.version !== request.baseVersion)
          throw conflict(
            `Online store settings changed on the server (version ${current.version})`,
          );
        const { slug = current.slug, published = current.published, ...changes } = request.changes;
        if (published && slug === null) throw badRequest("Set a store slug before publishing");

        const values = onlineStoreValuesSchema.parse({ ...current.values, ...changes });
        const upi = await readStoreUpiPayee(tx, ctx.businessId, values.upiBankAccountId);
        if (changes.upiBankAccountId && !upi)
          throw badRequest("Choose an active business bank account with a UPI ID");
        if (published && !values.codEnabled && !upi)
          throw badRequest(
            "Enable cash on delivery or select an active UPI account before publishing",
          );
        const update = {
          slug,
          published,
          values,
          version: current.version + 1,
          updatedAt: new Date(),
          updatedByUserId: ctx.userId,
        };
        await tx
          .insert(businessOnlineStores)
          .values({ businessId: ctx.businessId, ...update })
          .onConflictDoUpdate({ target: businessOnlineStores.businessId, set: update });
        return {
          response: {
            onlineStore: {
              ...update,
              businessId: ctx.businessId,
              updatedAt: update.updatedAt.toISOString(),
            },
          },
          events: [
            {
              entity: "online-store",
              entityId: ctx.businessId,
              op: current.version === 0 ? "create" : "update",
              version: update.version,
              payload: { slug, published },
            },
          ],
        };
      },
    );
  } catch (error) {
    if (isSlugConflict(error)) throw conflict("That store slug is already in use");
    throw error;
  }
}

function isSlugConflict(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ("code" in error && error.code === "23505" && "constraint" in error)
    return error.constraint === "business_online_stores_slug_key";
  return isSlugConflict(error.cause);
}

export function getStorefrontCatalog(
  slug: string,
  query: z.output<typeof storefrontCatalogQuerySchema>,
) {
  return withPublishedStore(slug, false, async (tx, store) => {
    const [profile] = await tx
      .select({ name: businesses.name, phone: businesses.phone })
      .from(businesses)
      .where(and(eq(businesses.id, store.businessId), isNull(businesses.deletedAt)));
    if (!profile) throw notFound("Storefront is unavailable");

    const values = { ...defaultOnlineStoreValues, ...store.values };
    const upi = await readStoreUpiPayee(tx, store.businessId, values.upiBankAccountId);
    const inStock = sql<
      boolean | null
    >`case when ${items.type} = 'service' then null else coalesce((
      select sum(${stockMovements.qtyMilli})
        from ${stockMovements}
        where ${stockMovements.businessId} = ${items.businessId}
          and ${stockMovements.itemId} = ${items.id}
          and ${stockMovements.godownId} is null
    ), 0) > 0 end`;
    const visibleItems = and(
      eq(items.businessId, store.businessId),
      isNull(items.deletedAt),
      eq(items.showInOnlineStore, true),
      values.hideOutOfStock ? sql`${inStock} is not false` : undefined,
    );
    const categories = await tx
      .selectDistinct({ id: itemCategories.id, name: itemCategories.name })
      .from(itemCategories)
      .innerJoin(
        items,
        and(
          eq(itemCategories.businessId, items.businessId),
          eq(itemCategories.id, items.categoryId),
        ),
      )
      .where(and(isNull(itemCategories.archivedAt), visibleItems))
      .orderBy(asc(itemCategories.name), asc(itemCategories.id));

    const rows = await tx
      .select({
        id: items.id,
        name: items.name,
        description: items.description,
        category: { id: itemCategories.id, name: itemCategories.name },
        unit: items.unit,
        salePricePaise: items.salePricePaise,
        gstRateBp: items.gstRateBp,
        cessRateBp: items.cessRateBp,
        priceIsInclusive: items.priceIsInclusive,
        wholesale: sql<
          ItemPricingValues["wholesale"]
        >`case when ${items.tracking}->>'mode' <> 'batch' then ${itemPricing.values}->'wholesale' else null end`,
        inStock,
      })
      .from(items)
      .leftJoin(
        itemCategories,
        and(
          eq(itemCategories.businessId, items.businessId),
          eq(itemCategories.id, items.categoryId),
          isNull(itemCategories.archivedAt),
        ),
      )
      .leftJoin(
        itemPricing,
        and(eq(itemPricing.businessId, items.businessId), eq(itemPricing.itemId, items.id)),
      )
      .where(
        and(
          visibleItems,
          query.q === undefined
            ? undefined
            : sql`strpos(lower(${items.name}), lower(${query.q})) > 0`,
          query.categoryId === undefined ? undefined : eq(itemCategories.id, query.categoryId),
        ),
      )
      .orderBy(asc(sql`lower(${items.name})`), asc(items.id))
      .offset(query.offset)
      .limit(query.limit + 1);

    const next = query.offset + query.limit;
    return storefrontCatalogResponseSchema.parse({
      store: {
        slug,
        name: profile.name,
        phone: values.showBusinessPhone ? profile.phone : null,
        tagline: values.tagline,
        orderPolicy: values.orderPolicy,
        minOrderPaise: values.minOrderPaise,
        deliveryChargePaise: values.deliveryChargePaise,
        freeDeliveryFromPaise: values.freeDeliveryFromPaise,
        limitOrdersToStock: values.limitOrdersToStock,
        deliveryGstRateBp: values.deliveryGstRateBp,
        paymentMethods: [...(values.codEnabled ? ["cod"] : []), ...(upi ? ["upi"] : [])],
      },
      categories,
      items: rows
        .slice(0, query.limit)
        .map((row) => ({
          ...row,
          wholesale: values.wholesaleEnabled ? row.wholesale : null,
          priceIsInclusive: row.priceIsInclusive === 1,
        })),
      nextOffset: rows.length > query.limit && next <= 10000 ? next : null,
    });
  });
}
