import {
  createItemCategorySchema,
  itemCategoryResponseSchema,
  updateItemCategorySchema,
  type CreateItemCategoryInput,
  type UpdateItemCategoryInput,
} from "@pos/contracts";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Tx } from "../../db/client.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { itemCategories, items } from "../../db/schema/items.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";

export function serializeCategory(row: typeof itemCategories.$inferSelect) {
  return { id: row.id, name: row.name, version: row.version, archived: row.archivedAt !== null };
}

function result(row: typeof itemCategories.$inferSelect, op: "create" | "update") {
  const category = serializeCategory(row);
  return {
    response: { category },
    events: [
      { entity: "item-category", entityId: row.id, op, version: row.version, payload: category },
    ],
  };
}

export async function requireActiveItemCategory(tx: Tx, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const [category] = await tx
    .select({ id: itemCategories.id })
    .from(itemCategories)
    .where(and(eq(itemCategories.id, categoryId), isNull(itemCategories.archivedAt)));
  if (!category) throw badRequest("Choose an active item category from this business");
}

async function checkName(tx: Tx, name: string, id?: string) {
  const [existing] = await tx
    .select({ id: itemCategories.id })
    .from(itemCategories)
    .where(
      and(isNull(itemCategories.archivedAt), sql`lower(${itemCategories.name}) = lower(${name})`),
    );
  if (existing && existing.id !== id)
    throw conflict("An active item category already has this name");
}

export function listItemCategories(ctx: RequestContext) {
  return withTenant(ctx.businessId, async (tx) => ({
    categories: (
      await tx
        .select()
        .from(itemCategories)
        .orderBy(asc(itemCategories.name), asc(itemCategories.id))
    ).map(serializeCategory),
  }));
}

export function createItemCategory(ctx: RequestContext, input: CreateItemCategoryInput) {
  const request = createItemCategorySchema.parse(input);
  return writeTenantResource(
    ctx,
    "item-category.create.v1",
    ctx.businessId,
    request,
    itemCategoryResponseSchema,
    async (tx) => {
      await checkName(tx, request.name);
      const [row] = await tx
        .insert(itemCategories)
        .values({
          id: request.id ?? uuidv7(),
          businessId: ctx.businessId,
          name: request.name,
        })
        .onConflictDoNothing({ target: itemCategories.id })
        .returning();
      if (!row) throw conflict('Item category ID is unavailable');
      return result(row!, "create");
    },
  );
}

export function updateItemCategory(
  ctx: RequestContext,
  categoryId: string,
  input: UpdateItemCategoryInput,
) {
  const request = updateItemCategorySchema.parse(input);
  return writeTenantResource(
    ctx,
    "item-category.update.v1",
    categoryId,
    request,
    itemCategoryResponseSchema,
    async (tx) => {
      const [current] = await tx
        .select()
        .from(itemCategories)
        .where(eq(itemCategories.id, categoryId));
      if (!current) throw notFound("Item category not found");
      if (current.version !== request.baseVersion)
        throw conflict("Item category version has changed");
      const archived = request.archived ?? current.archivedAt !== null;
      const name = request.name ?? current.name;
      if (!archived) await checkName(tx, name, categoryId);
      if (archived && !current.archivedAt) {
        const [assigned] = await tx
          .select({ id: items.id })
          .from(items)
          .where(and(eq(items.categoryId, categoryId), isNull(items.deletedAt)))
          .limit(1);
        if (assigned) throw conflict("Unassign active items before archiving this category");
      }
      const [updated] = await tx
        .update(itemCategories)
        .set({
          name,
          archivedAt: archived ? (current.archivedAt ?? new Date()) : null,
          version: current.version + 1,
        })
        .where(eq(itemCategories.id, categoryId))
        .returning();
      return result(updated!, "update");
    },
  );
}
