import {
  createPartyOpeningEntrySchema, createPartySchema, partiesQuerySchema, partiesResponseSchema, partyBankDetailsResponseSchema,
  partyBankMutationResponseSchema, partyDateOfBirthIssue, partyMutationSchema, partyOpeningEntrySchema, partyResponseSchema, patchPartySchema,
  setPartyBankDetailsSchema, type CreatePartyInput, type CreatePartyOpeningEntryInput, type PartiesQuery, type PartyProfile,
  type PartyMutationInput, type PatchPartyInput, type SetPartyBankDetailsInput,
} from "@pos/contracts";
import { and, asc, count, desc, eq, getTableColumns, ilike, isNull, or, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { readPartyBalances } from "../../db/queries/party-balance.ts";
import { invoices } from "../../db/schema/invoices.ts";
import { ledgerEntries } from "../../db/schema/ledger.ts";
import { parties, partyDefinitions, partyOpeningEntries } from "../../db/schema/parties.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";
import { requirePartyVersion, writePartyResource } from "./parties.mutations.ts";

const { bankDetails: _bankDetails, ...profileColumns } = getTableColumns(parties);
const businessCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});
const listColumns = {
  id: parties.id, businessId: parties.businessId, name: parties.name, type: parties.type,
  phone: parties.phone, categoryId: parties.categoryId, version: parties.version,
  createdAt: parties.createdAt, updatedAt: parties.updatedAt, deletedAt: parties.deletedAt,
};

function serializeDates<T extends { createdAt: Date; updatedAt: Date; deletedAt: Date | null }>(
  { createdAt, updatedAt, deletedAt, ...row }: T,
) {
  return { ...row, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString(), archivedAt: deletedAt?.toISOString() ?? null };
}

function partyWhere(ctx: RequestContext, id: string) {
  return and(eq(parties.businessId, ctx.businessId), eq(parties.id, id));
}

async function readParty(tx: Tx, ctx: RequestContext, id: string) {
  const [row] = await tx.select({ party: profileColumns, opening: partyOpeningEntries }).from(parties)
    .leftJoin(partyOpeningEntries, and(eq(partyOpeningEntries.businessId, parties.businessId), eq(partyOpeningEntries.partyId, parties.id)))
    .where(partyWhere(ctx, id));
  if (!row) throw notFound("Party not found");
  const openingEntry = row.opening ? partyOpeningEntrySchema.parse({ ...row.opening, createdAt: row.opening.createdAt.toISOString() }) : null;
  return partyResponseSchema.parse({ party: { ...serializeDates(row.party), openingEntry } }).party;
}

function partyEvent(party: PartyProfile, op: "create" | "update" | "delete") {
  return {
    entity: "party", entityId: party.id, op, version: party.version,
    payload: op === "delete" ? { id: party.id, archivedAt: party.archivedAt } : party,
  };
}

async function requireActiveDefinition(tx: Tx, ctx: RequestContext, id: string, kind: "category" | "custom-field") {
  const [definition] = await tx.select({ id: partyDefinitions.id }).from(partyDefinitions).where(and(
    eq(partyDefinitions.businessId, ctx.businessId), eq(partyDefinitions.id, id),
    eq(partyDefinitions.kind, kind), isNull(partyDefinitions.deletedAt),
  ));
  if (!definition) throw badRequest(kind === "category" ? "Choose an active party category" : "Choose an active party custom field");
}

async function checkProfileChanges(tx: Tx, ctx: RequestContext, changes: PatchPartyInput["changes"], old?: PartyProfile) {
  if (changes.categoryId) await requireActiveDefinition(tx, ctx, changes.categoryId, "category");
  for (const field of changes.customValues ?? []) {
    // Archived definitions retain their existing values. A client can drop
    // those values explicitly, or leave them intact while changing active fields.
    if (old?.customValues.some(value => value.fieldId === field.fieldId && value.value === field.value)) continue;
    await requireActiveDefinition(tx, ctx, field.fieldId, "custom-field");
  }
  const dobIssue = partyDateOfBirthIssue(changes.dateOfBirth, businessCalendar.format(new Date()));
  if (dobIssue) throw badRequest(dobIssue);
}

export function listParties(ctx: RequestContext, input: PartiesQuery) {
  const query = partiesQuerySchema.parse(input);
  const search = query.search?.replace(/[\\%_]/g, "\\$&");
  const where = and(
    eq(parties.businessId, ctx.businessId),
    query.includeArchived === "true" ? undefined : isNull(parties.deletedAt),
    query.type ? eq(parties.type, query.type) : undefined,
    query.categoryId ? eq(parties.categoryId, query.categoryId) : undefined,
    search ? or(ilike(parties.name, `%${search}%`), ilike(parties.phone, `%${search}%`)) : undefined,
  );
  const order = query.sortOrder === "desc" ? desc : asc;
  const sortColumn = query.sortBy === "name" ? sql`lower(${parties.name})` : parties.createdAt;
  return withTenant(ctx.businessId, async tx => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    const rows = await tx.select(listColumns).from(parties).where(where)
      .orderBy(order(sortColumn), asc(parties.id)).limit(query.perPage).offset((query.page - 1) * query.perPage);
    const [total] = await tx.select({ count: count() }).from(parties).where(where);
    const balances = query.includeBalance === "true"
      ? await readPartyBalances(tx, ctx.businessId, rows.map(row => row.id), businessCalendar.format(new Date()))
      : undefined;
    const entries = rows.map(row => ({
      ...serializeDates(row),
      ...(balances && { balancePaise: balances.get(row.id) ?? 0 }),
    }));
    return partiesResponseSchema.parse({ parties: entries, totalCount: total!.count, page: query.page, perPage: query.perPage });
  });
}

export function getParty(ctx: RequestContext, id: string) {
  return withTenant(ctx.businessId, async tx => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    return { party: await readParty(tx, ctx, id) };
  });
}

export function createParty(ctx: RequestContext, input: CreatePartyInput) {
  const request = createPartySchema.parse(input);
  const { id, mutationId: _mutationId, openingEntry, ...values } = request;
  return writePartyResource(ctx, "party.create.v1", id, request, partyResponseSchema, async tx => {
    await checkProfileChanges(tx, ctx, values);
    const [row] = await tx.insert(parties).values({ id, businessId: ctx.businessId, ...values })
      .onConflictDoNothing({ target: parties.id }).returning({ id: parties.id });
    if (!row) throw conflict("Party ID is unavailable; use a new ID");
    if (openingEntry) {
      const [entry] = await tx.insert(partyOpeningEntries).values({
        ...openingEntry, businessId: ctx.businessId, partyId: id, createdByUserId: ctx.userId,
      }).onConflictDoNothing({ target: partyOpeningEntries.id }).returning({ id: partyOpeningEntries.id });
      if (!entry) throw conflict("Opening entry ID is unavailable; use a new ID");
    }
    const party = await readParty(tx, ctx, id);
    return { response: { party }, events: [partyEvent(party, "create")] };
  });
}

export function createPartyOpeningEntry(ctx: RequestContext, id: string, input: CreatePartyOpeningEntryInput) {
  const request = createPartyOpeningEntrySchema.parse(input);
  return writePartyResource(ctx, "party.opening-entry.v1", id, request, partyResponseSchema, async tx => {
    const old = await readParty(tx, ctx, id);
    requirePartyVersion(old.version, request.baseVersion);
    if (old.archivedAt || old.openingEntry) throw conflict("Opening entry requires an active party without an existing opening");
    const [invoice] = await tx.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.businessId, ctx.businessId), eq(invoices.partyId, id))).limit(1);
    const [entry] = await tx.select({ id: ledgerEntries.id }).from(ledgerEntries).where(and(eq(ledgerEntries.businessId, ctx.businessId), eq(ledgerEntries.partyId, id))).limit(1);
    if (invoice || entry) throw conflict("Party already has accounting history");
    const [opening] = await tx.insert(partyOpeningEntries).values({ ...request.openingEntry, businessId: ctx.businessId, partyId: id, createdByUserId: ctx.userId })
      .onConflictDoNothing({ target: partyOpeningEntries.id }).returning({ id: partyOpeningEntries.id });
    if (!opening) throw conflict("Opening entry ID is unavailable");
    await tx.update(parties).set({ version: old.version + 1, updatedAt: new Date() }).where(partyWhere(ctx, id));
    const party = await readParty(tx, ctx, id);
    return { response: { party }, events: [partyEvent(party, "update")] };
  });
}

export function patchParty(ctx: RequestContext, id: string, input: PatchPartyInput) {
  const request = patchPartySchema.parse(input);
  return writePartyResource(ctx, "party.patch.v1", id, request, partyResponseSchema, async tx => {
    const old = await readParty(tx, ctx, id);
    requirePartyVersion(old.version, request.baseVersion);
    if (old.archivedAt) throw conflict("Restore the party before editing it");
    await checkProfileChanges(tx, ctx, request.changes, old);
    await tx.update(parties).set({ ...request.changes, version: old.version + 1, updatedAt: new Date() })
      .where(partyWhere(ctx, id));
    const party = await readParty(tx, ctx, id);
    return { response: { party }, events: [partyEvent(party, "update")] };
  });
}

export function setPartyArchived(ctx: RequestContext, id: string, input: PartyMutationInput, archived: boolean) {
  const request = partyMutationSchema.parse(input);
  return writePartyResource(ctx, archived ? "party.archive.v1" : "party.restore.v1", id, request, partyResponseSchema, async tx => {
    const old = await readParty(tx, ctx, id);
    requirePartyVersion(old.version, request.baseVersion);
    if (Boolean(old.archivedAt) === archived) throw conflict(archived ? "Party is already archived" : "Party is already active");
    if (archived) {
      const [invoice] = await tx.select({ id: invoices.id }).from(invoices)
        .where(and(eq(invoices.businessId, ctx.businessId), eq(invoices.partyId, id))).limit(1);
      const [entry] = await tx.select({ id: ledgerEntries.id }).from(ledgerEntries)
        .where(and(eq(ledgerEntries.businessId, ctx.businessId), eq(ledgerEntries.partyId, id))).limit(1);
      if (old.openingEntry || invoice || entry) throw conflict("Party has accounting history and cannot be archived");
    } else if (old.categoryId) {
      // Category archive keeps historical assignments. A restored party can
      // return without that category if it was archived in the meantime.
      const [category] = await tx.select({ id: partyDefinitions.id }).from(partyDefinitions)
        .where(and(eq(partyDefinitions.businessId, ctx.businessId), eq(partyDefinitions.id, old.categoryId), isNull(partyDefinitions.deletedAt)));
      if (!category) await tx.update(parties).set({ categoryId: null }).where(partyWhere(ctx, id));
    }
    const now = new Date();
    await tx.update(parties).set({ deletedAt: archived ? now : null, version: old.version + 1, updatedAt: now })
      .where(partyWhere(ctx, id));
    const party = await readParty(tx, ctx, id);
    return { response: { party }, events: [partyEvent(party, archived ? "delete" : "update")] };
  });
}

export function getPartyBankDetails(ctx: RequestContext, id: string) {
  return withTenant(ctx.businessId, async tx => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    await requireCurrentMember(tx, ctx, true);
    const [row] = await tx.select({ partyId: parties.id, version: parties.version, details: parties.bankDetails })
      .from(parties).where(partyWhere(ctx, id));
    if (!row) throw notFound("Party not found");
    return partyBankDetailsResponseSchema.parse(row);
  });
}

export function setPartyBankDetails(ctx: RequestContext, id: string, input: SetPartyBankDetailsInput) {
  const request = setPartyBankDetailsSchema.parse(input);
  return writePartyResource(ctx, "party.bank-details.v1", id, request, partyBankMutationResponseSchema, async tx => {
    const old = await readParty(tx, ctx, id);
    requirePartyVersion(old.version, request.baseVersion);
    if (old.archivedAt) throw conflict("Restore the party before editing bank details");
    let bankDetails = null;
    if (request.details) {
      const { confirmAccountNumber: _confirmation, ...details } = request.details;
      bankDetails = details;
    }
    const [updated] = await tx.update(parties).set({
      bankDetails: bankDetails,
      version: old.version + 1, updatedAt: new Date(),
    }).where(partyWhere(ctx, id)).returning({ partyId: parties.id, version: parties.version });
    const party = await readParty(tx, ctx, id);
    return { response: { ...updated!, hasBankDetails: bankDetails !== null }, events: [partyEvent(party, "update")] };
  });
}
