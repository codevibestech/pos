import {
  itemPricingResponseSchema,
  itemPricingValuesSchema,
  patchItemPricingSchema,
  putItemPartyPriceSchema,
  deleteItemPartyPriceSchema,
  type PatchItemPricingInput,
  type PutItemPartyPriceInput,
  type DeleteItemPartyPriceInput,
  type ItemPricingValues,
} from "@pos/contracts";
import { and, eq, isNull } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { withTenant } from "../../db/tenant.ts";
import { items } from "../../db/schema/items.ts";
import { parties } from "../../db/schema/parties.ts";
import { itemPricing } from "../../db/schema/item-pricing.ts";
import type { RequestContext } from "../../http/context.ts";
import { conflict, notFound } from "../../http/errors.ts";

async function activeItem(tx: Tx, itemId: string) {
  const [item] = await tx
    .select()
    .from(items)
    .where(and(eq(items.id, itemId), isNull(items.deletedAt)));
  if (!item) throw notFound("Item not found");
  return item;
}
async function current(tx: Tx, ctx: RequestContext, itemId: string) {
  const [row] = await tx.select().from(itemPricing).where(eq(itemPricing.itemId, itemId));
  return serializeItemPricing(ctx.businessId, itemId, row);
}
export function serializeItemPricing(businessId: string, itemId: string, row?: typeof itemPricing.$inferSelect) {
  return {
    businessId,
    itemId,
    version: row?.version ?? 0,
    ...(row?.values ?? { wholesale: null, partyPrices: [] }),
    updatedAt: row?.updatedAt.toISOString() ?? null,
    updatedByUserId: row?.updatedByUserId ?? null,
  };
}
export function getItemPricing(ctx: RequestContext, itemId: string) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    await requireCurrentMember(tx, ctx);
    await activeItem(tx, itemId);
    return itemPricingResponseSchema.parse({ pricing: await current(tx, ctx, itemId) });
  });
}
function mutate(
  ctx: RequestContext,
  itemId: string,
  operation: string,
  request: { mutationId: string; baseVersion: number },
  change: (values: ItemPricingValues, tx: Tx) => Promise<ItemPricingValues>,
) {
  return writeTenantResource(
    ctx,
    operation,
    itemId,
    request,
    itemPricingResponseSchema,
    async (tx) => {
      const item = await activeItem(tx, itemId);
      const old = await current(tx, ctx, itemId);
      if (old.version !== request.baseVersion)
        throw conflict(`Item pricing changed on the server (version ${old.version})`);
      const values = itemPricingValuesSchema.parse(
        await change({ wholesale: old.wholesale, partyPrices: old.partyPrices }, tx),
      );
      const changedWholesale =
        values.wholesale &&
        (!old.wholesale ||
          values.wholesale.pricePaise !== old.wholesale.pricePaise ||
          values.wholesale.minQtyMilli !== old.wholesale.minQtyMilli ||
          values.wholesale.priceIncludesTax !== old.wholesale.priceIncludesTax);
      const changedPartyPrices = values.partyPrices.some(
        (row) =>
          !old.partyPrices.some(
            (prior) =>
              prior.partyId === row.partyId &&
              prior.pricePaise === row.pricePaise &&
              prior.priceIncludesTax === row.priceIncludesTax,
          ),
      );
      if (item.tracking.mode === "batch" && (changedWholesale || changedPartyPrices))
        throw conflict(
          "Automatic wholesale and party prices are not supported for batched items yet",
        );
      const updatedAt = new Date();
      const saved = {
        businessId: ctx.businessId,
        itemId,
        values,
        version: old.version + 1,
        updatedAt,
        updatedByUserId: ctx.userId,
      };
      await tx
        .insert(itemPricing)
        .values(saved)
        .onConflictDoUpdate({ target: itemPricing.itemId, set: saved });
      const pricing = {
        ...values,
        businessId: ctx.businessId,
        itemId,
        version: saved.version,
        updatedAt: updatedAt.toISOString(),
        updatedByUserId: ctx.userId,
      };
      return {
        response: { pricing },
        events: [
          {
            entity: "item-pricing",
            entityId: itemId,
            op: old.version === 0 ? "create" : "update",
            version: pricing.version,
            payload: pricing,
          },
        ],
      };
    },
  );
}
export function patchItemPricing(
  ctx: RequestContext,
  itemId: string,
  input: PatchItemPricingInput,
) {
  const request = patchItemPricingSchema.parse(input);
  return mutate(ctx, itemId, "item-pricing.wholesale.v1", request, async (values) => ({
    ...values,
    wholesale: request.wholesale,
  }));
}
export function putItemPartyPrice(
  ctx: RequestContext,
  itemId: string,
  partyId: string,
  input: PutItemPartyPriceInput,
) {
  const parsed = putItemPartyPriceSchema.parse(input);
  const request = { ...parsed, partyId };
  return mutate(ctx, itemId, "item-pricing.party.put.v1", request, async (values, tx) => {
    const [party] = await tx
      .select({ id: parties.id })
      .from(parties)
      .where(and(eq(parties.id, partyId), isNull(parties.deletedAt)));
    if (!party) throw notFound("Party not found");
    return {
      ...values,
      partyPrices: [
        ...values.partyPrices.filter((row) => row.partyId !== partyId),
        { partyId, pricePaise: request.pricePaise, priceIncludesTax: request.priceIncludesTax },
      ].sort((a, b) => a.partyId.localeCompare(b.partyId)),
    };
  });
}
export function deleteItemPartyPrice(
  ctx: RequestContext,
  itemId: string,
  partyId: string,
  input: DeleteItemPartyPriceInput,
) {
  const request = { ...deleteItemPartyPriceSchema.parse(input), partyId };
  return mutate(ctx, itemId, "item-pricing.party.delete.v1", request, async (values) => {
    if (!values.partyPrices.some((row) => row.partyId === partyId))
      throw notFound("Party price not found");
    return { ...values, partyPrices: values.partyPrices.filter((row) => row.partyId !== partyId) };
  });
}
