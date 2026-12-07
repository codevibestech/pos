import {
  createPartyDefinitionSchema, MAX_PARTY_CUSTOM_FIELDS, partyDefinitionResponseSchema,
  partyDefinitionsQuerySchema, partyDefinitionsResponseSchema, partyMutationSchema, renamePartyDefinitionSchema,
  type CreatePartyDefinitionInput, type PartyDefinitionKind, type PartyDefinitionsQuery,
  type PartyMutationInput, type RenamePartyDefinitionInput,
} from "@pos/contracts";
import { and, asc, count, eq, isNull, ne, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { lockManagedBusiness } from "../../db/queries/manage-users.ts";
import { parties, partyDefinitions } from "../../db/schema/parties.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { conflict, notFound } from "../../http/errors.ts";
import { requirePartyVersion, writePartyResource } from "./parties.mutations.ts";

type DefinitionRow = typeof partyDefinitions.$inferSelect;

export function definitionFor({ createdAt, updatedAt, deletedAt, ...row }: DefinitionRow) {
  return { ...row, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString(), archivedAt: deletedAt?.toISOString() ?? null };
}

function scope(ctx: RequestContext, kind: PartyDefinitionKind) {
  return and(eq(partyDefinitions.businessId, ctx.businessId), eq(partyDefinitions.kind, kind));
}

function activePartyAssignments(ctx: RequestContext, categoryId: string) {
  return and(eq(parties.businessId, ctx.businessId), eq(parties.categoryId, categoryId), isNull(parties.deletedAt));
}

export function listPartyDefinitions(ctx: RequestContext, kind: PartyDefinitionKind, input: PartyDefinitionsQuery) {
  const query = partyDefinitionsQuerySchema.parse(input);
  const where = and(scope(ctx, kind), query.includeArchived === "true" ? undefined : isNull(partyDefinitions.deletedAt));
  return withTenant(ctx.businessId, async tx => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    const assignments = tx.select({
      categoryId: parties.categoryId,
      activeCount: count().as("active_count"),
    }).from(parties).where(and(eq(parties.businessId, ctx.businessId), isNull(parties.deletedAt)))
      .groupBy(parties.categoryId).as("category_assignments");
    const partyCount = kind === "category"
      ? sql<number>`coalesce(${assignments.activeCount}, 0)`.mapWith(Number)
      : sql<null>`null`;
    const rows = await tx.select({ definition: partyDefinitions, partyCount }).from(partyDefinitions)
      .leftJoin(assignments, kind === "category" ? eq(assignments.categoryId, partyDefinitions.id) : sql`false`)
      .where(where)
      .orderBy(asc(sql`lower(${partyDefinitions.name})`), asc(partyDefinitions.id))
      .limit(query.perPage).offset((query.page - 1) * query.perPage);
    const [total] = await tx.select({ count: count() }).from(partyDefinitions).where(where);
    return partyDefinitionsResponseSchema.parse({
      definitions: rows.map(row => ({ ...definitionFor(row.definition), partyCount: row.partyCount })),
      totalCount: total!.count, page: query.page, perPage: query.perPage,
    });
  });
}

async function checkActiveName(tx: Tx, ctx: RequestContext, kind: PartyDefinitionKind, name: string, exclude?: string) {
  const [row] = await tx.select({ id: partyDefinitions.id }).from(partyDefinitions).where(and(
    scope(ctx, kind), isNull(partyDefinitions.deletedAt),
    sql`lower(${partyDefinitions.name}) = lower(${name})`, exclude ? ne(partyDefinitions.id, exclude) : undefined,
  ));
  if (row) throw conflict("An active definition already uses that name");
}

async function checkDefinitionLimit(tx: Tx, ctx: RequestContext, kind: PartyDefinitionKind) {
  if (kind !== "custom-field") return;
  const [total] = await tx.select({ count: count() }).from(partyDefinitions)
    .where(and(scope(ctx, kind), isNull(partyDefinitions.deletedAt)));
  if (total!.count >= MAX_PARTY_CUSTOM_FIELDS) throw conflict("Active custom-field limit reached");
}

function savedDefinition(row: DefinitionRow, op: "create" | "update" | "delete") {
  const definition = definitionFor(row);
  return {
    response: { definition },
    events: [{
      entity: row.kind === "category" ? "party-category" : "party-custom-field",
      entityId: row.id, version: row.version, op, payload: definition,
    }],
  };
}

export function createPartyDefinition(ctx: RequestContext, kind: PartyDefinitionKind, input: CreatePartyDefinitionInput) {
  const request = createPartyDefinitionSchema.parse(input);
  return writePartyResource(ctx, `party.${kind}.create.v1`, request.id, request, partyDefinitionResponseSchema, async tx => {
    await checkDefinitionLimit(tx, ctx, kind);
    await checkActiveName(tx, ctx, kind, request.name);
    const [row] = await tx.insert(partyDefinitions).values({
      businessId: ctx.businessId, kind, id: request.id, name: request.name,
    }).onConflictDoNothing({ target: partyDefinitions.id }).returning();
    if (!row) throw conflict("Definition ID is unavailable; use a new ID");
    return savedDefinition(row, "create");
  });
}

async function editDefinition(
  ctx: RequestContext, kind: PartyDefinitionKind, id: string,
  request: PartyMutationInput, operation: "rename" | "archive" | "restore",
  change: (tx: Tx, row: DefinitionRow) => Promise<Partial<Pick<DefinitionRow, "name" | "deletedAt">>>,
) {
  return writePartyResource(ctx, `party.${kind}.${operation}.v1`, id, request, partyDefinitionResponseSchema, async tx => {
    const where = and(scope(ctx, kind), eq(partyDefinitions.id, id));
    const [old] = await tx.select().from(partyDefinitions).where(where);
    if (!old) throw notFound("Definition not found");
    requirePartyVersion(old.version, request.baseVersion);
    const changes = await change(tx, old);
    const [updated] = await tx.update(partyDefinitions)
      .set({ ...changes, version: old.version + 1, updatedAt: new Date() }).where(where).returning();
    return savedDefinition(updated!, operation === "archive" ? "delete" : "update");
  });
}

export function renamePartyDefinition(ctx: RequestContext, kind: PartyDefinitionKind, id: string, input: RenamePartyDefinitionInput) {
  const request = renamePartyDefinitionSchema.parse(input);
  return editDefinition(ctx, kind, id, request, "rename", async (tx, old) => {
    if (old.deletedAt) throw conflict("Restore the definition before renaming it");
    await checkActiveName(tx, ctx, kind, request.name, id);
    return { name: request.name };
  });
}

export function setPartyDefinitionArchived(ctx: RequestContext, kind: PartyDefinitionKind, id: string, input: PartyMutationInput, archived: boolean) {
  const request = partyMutationSchema.parse(input);
  return editDefinition(ctx, kind, id, request, archived ? "archive" : "restore", async (tx, old) => {
    if (Boolean(old.deletedAt) === archived) throw conflict(archived ? "Definition is already archived" : "Definition is already active");
    if (archived && kind === "category") {
      const [party] = await tx.select({ id: parties.id }).from(parties).where(activePartyAssignments(ctx, id)).limit(1);
      if (party) throw conflict("Clear active party assignments before archiving this category");
    }
    if (!archived) {
      await checkDefinitionLimit(tx, ctx, kind);
      await checkActiveName(tx, ctx, kind, old.name, id);
    }
    return { deletedAt: archived ? new Date() : null };
  });
}
