import {
  archiveBankAccountSchema, bankAccountResponseSchema, bankAccountSchema,
  bankAccountsResponseSchema, bankOpeningEntrySchema, createBankAccountSchema,
  MAX_PROFILE_VERSION, patchBankAccountSchema, paymentQrResponseSchema, uuidSchema,
  type ArchiveBankAccountInput, type BankAccount, type BankOpeningEntry,
  type CreateBankAccountInput, type PatchBankAccountInput,
} from "@pos/contracts";
import { createUpiPaymentQr } from "@pos/payments";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import type { Tx } from "../../db/client.ts";
import { mutationRequestHash } from "../../db/mutations.ts";
import { bankAccounts, bankOpeningEntries } from "../../db/schema/bank-accounts.ts";
import { businesses } from "../../db/schema/businesses.ts";
import { businessInvoiceSettings } from "../../db/schema/invoice-settings.ts";
import { appliedMutations } from "../../db/schema/sync.ts";
import { appendSyncLog } from "../../db/sync.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { AppError, badRequest, conflict, notFound } from "../../http/errors.ts";

const operations = ["bank-account.create.v1", "bank-account.patch.v1", "bank-account.archive.v1", "bank-account.restore.v1"] as const;
type BankOperation = typeof operations[number];
const storedBankMutationSchema = z.object({
  operation: z.enum(operations), actorId: z.string().uuid(), requestHash: z.string(), response: bankAccountResponseSchema,
}).strict();

function requireOwner(ctx: RequestContext) {
  if (ctx.role !== "owner") throw new AppError(403, "forbidden", "Requires role: owner");
}

async function requireBusiness(tx: Tx, businessId: string, lock = false) {
  const query = tx.select({ id: businesses.id }).from(businesses)
    .where(and(eq(businesses.id, businessId), isNull(businesses.deletedAt)));
  const [business] = await (lock ? query.for("update") : query);
  if (!business) throw notFound("Business not found");
}

function openingFor(row: typeof bankOpeningEntries.$inferSelect): BankOpeningEntry {
  return bankOpeningEntrySchema.parse({ ...row, createdAt: row.createdAt.toISOString() });
}

function accountFor(row: typeof bankAccounts.$inferSelect, opening?: typeof bankOpeningEntries.$inferSelect | null): BankAccount {
  return bankAccountSchema.parse({
    ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt?.toISOString() ?? null, openingEntry: opening ? openingFor(opening) : null,
  });
}

async function readAccount(tx: Tx, businessId: string, id: string): Promise<BankAccount> {
  const [row] = await tx.select({ account: bankAccounts, opening: bankOpeningEntries }).from(bankAccounts)
    .leftJoin(bankOpeningEntries, and(eq(bankOpeningEntries.businessId, bankAccounts.businessId), eq(bankOpeningEntries.bankAccountId, bankAccounts.id)))
    .where(and(eq(bankAccounts.businessId, businessId), eq(bankAccounts.id, id)));
  if (!row) throw notFound("Bank account not found");
  return accountFor(row.account, row.opening);
}

async function readSelections(tx: Tx, businessId: string) {
  const [settings] = await tx.select({ bankAccountId: businessInvoiceSettings.bankAccountId, paymentQrBankAccountId: businessInvoiceSettings.paymentQrBankAccountId })
    .from(businessInvoiceSettings).where(eq(businessInvoiceSettings.businessId, businessId));
  return settings;
}

/** Every account, archived included, with its opening: the Cash & Bank statement sources. */
export async function readAllBankAccounts(tx: Tx, businessId: string): Promise<BankAccount[]> {
  const rows = await tx.select({ account: bankAccounts, opening: bankOpeningEntries }).from(bankAccounts)
    .leftJoin(bankOpeningEntries, and(eq(bankOpeningEntries.businessId, bankAccounts.businessId), eq(bankOpeningEntries.bankAccountId, bankAccounts.id)))
    .where(eq(bankAccounts.businessId, businessId));
  return rows.map(row => accountFor(row.account, row.opening));
}

export function listBankAccounts(ctx: RequestContext, includeArchived = false) {
  return withTenant(ctx.businessId, async tx => {
    await requireBusiness(tx, ctx.businessId);
    const rows = await tx.select({ account: bankAccounts, opening: bankOpeningEntries }).from(bankAccounts)
      .leftJoin(bankOpeningEntries, and(eq(bankOpeningEntries.businessId, bankAccounts.businessId), eq(bankOpeningEntries.bankAccountId, bankAccounts.id)))
      .where(and(eq(bankAccounts.businessId, ctx.businessId), includeArchived ? undefined : isNull(bankAccounts.archivedAt)))
      .orderBy(asc(bankAccounts.createdAt), asc(bankAccounts.id));
    return bankAccountsResponseSchema.parse({ bankAccounts: rows.map(row => accountFor(row.account, row.opening)) });
  });
}

/** Includes archived metadata so owners can inspect an account before restoring. */
export function getBankAccount(ctx: RequestContext, id: string) {
  const accountId = uuidSchema.parse(id).toLowerCase();
  return withTenant(ctx.businessId, async tx => {
    await requireBusiness(tx, ctx.businessId);
    return { bankAccount: await readAccount(tx, ctx.businessId, accountId) };
  });
}

type BankWrite = { account: BankAccount; openingEntry?: BankOpeningEntry; op: "create" | "update" };
function applyBankMutation(ctx: RequestContext, operation: BankOperation, accountId: string, mutationId: string,
  request: unknown, write: (tx: Tx) => Promise<BankWrite>) {
  const requestHash = mutationRequestHash({ operation, accountId, request });
  return withTenant(ctx.businessId, async tx => {
    // Settings selection and account changes take the same parent lock first.
    // A concurrent archive cannot invalidate a selection between validation/commit.
    await requireBusiness(tx, ctx.businessId, true);
    const [existing] = await tx.select().from(appliedMutations)
      .where(and(eq(appliedMutations.businessId, ctx.businessId), eq(appliedMutations.mutationId, mutationId)));
    if (existing) {
      const stored = storedBankMutationSchema.safeParse(existing.result);
      if (!stored.success || stored.data.operation !== operation || stored.data.actorId !== ctx.userId ||
          stored.data.requestHash !== requestHash || stored.data.response.bankAccount.businessId !== ctx.businessId ||
          stored.data.response.bankAccount.id !== accountId) {
        throw conflict("Mutation ID already used for another actor or request");
      }
      return stored.data.response;
    }
    const result = await write(tx);
    const response = bankAccountResponseSchema.parse({ bankAccount: result.account });
    const [recorded] = await tx.insert(appliedMutations).values({
      mutationId, businessId: ctx.businessId, result: { operation, actorId: ctx.userId, requestHash, response },
    }).onConflictDoNothing({ target: appliedMutations.mutationId }).returning({ id: appliedMutations.mutationId });
    if (!recorded) throw conflict("Mutation ID is unavailable; use a new ID");
    await appendSyncLog(tx, {
      businessId: ctx.businessId, entity: "bank-account", entityId: accountId, op: result.op,
      version: result.account.version, payload: result.account, deviceId: ctx.deviceId,
    });
    if (result.openingEntry) await appendSyncLog(tx, {
      businessId: ctx.businessId, entity: "bank-opening-entry", entityId: result.openingEntry.id, op: "create",
      version: 1, payload: result.openingEntry, deviceId: ctx.deviceId,
    });
    return response;
  });
}

export function createBankAccount(ctx: RequestContext, input: CreateBankAccountInput) {
  requireOwner(ctx);
  const parsed = createBankAccountSchema.parse(input);
  return applyBankMutation(ctx, operations[0], parsed.id, parsed.mutationId, parsed, async tx => {
    const now = new Date();
    const [account] = await tx.insert(bankAccounts).values({
      id: parsed.id, businessId: ctx.businessId, name: parsed.name, details: parsed.details, upiId: parsed.upiId,
      version: 1, createdAt: now, updatedAt: now, updatedByUserId: ctx.userId,
    }).onConflictDoNothing({ target: bankAccounts.id }).returning();
    if (!account) throw conflict("Bank account ID is unavailable; use a new ID");
    let opening: typeof bankOpeningEntries.$inferSelect | undefined;
    if (parsed.openingEntry) {
      [opening] = await tx.insert(bankOpeningEntries).values({
        ...parsed.openingEntry, businessId: ctx.businessId, bankAccountId: parsed.id, createdAt: now, createdByUserId: ctx.userId,
      }).onConflictDoNothing({ target: bankOpeningEntries.id }).returning();
      if (!opening) throw conflict("Opening entry ID is unavailable; use a new ID");
    }
    return { account: accountFor(account, opening), ...(opening ? { openingEntry: openingFor(opening) } : {}), op: "create" };
  });
}

function checkVersion(account: BankAccount, baseVersion: number) {
  if (account.version !== baseVersion || account.version >= MAX_PROFILE_VERSION) {
    throw conflict(`Bank account changed on the server (version ${account.version})`);
  }
}

export function patchBankAccount(ctx: RequestContext, id: string, input: PatchBankAccountInput) {
  requireOwner(ctx);
  const accountId = uuidSchema.parse(id).toLowerCase();
  const parsed = patchBankAccountSchema.parse(input);
  return applyBankMutation(ctx, operations[1], accountId, parsed.mutationId, parsed, async tx => {
    const saved = await readAccount(tx, ctx.businessId, accountId);
    checkVersion(saved, parsed.baseVersion);
    if (saved.archivedAt !== null) throw conflict("Restore the bank account before editing it");
    const selections = await readSelections(tx, ctx.businessId);
    if (parsed.changes.details === null && selections?.bankAccountId === accountId) {
      throw conflict("Clear the invoice bank selection before removing bank details");
    }
    if (parsed.changes.upiId === null && selections?.paymentQrBankAccountId === accountId) {
      throw conflict("Clear the invoice payment QR selection before removing its UPI ID");
    }
    const [updated] = await tx.update(bankAccounts).set({ ...parsed.changes, version: saved.version + 1, updatedAt: new Date(), updatedByUserId: ctx.userId })
      .where(and(eq(bankAccounts.businessId, ctx.businessId), eq(bankAccounts.id, accountId), eq(bankAccounts.version, parsed.baseVersion))).returning();
    if (!updated) throw conflict("Bank account changed while updating");
    return { account: accountFor(updated, saved.openingEntry ? {
      ...saved.openingEntry, createdAt: new Date(saved.openingEntry.createdAt),
    } : null), op: "update" };
  });
}

function changeArchive(ctx: RequestContext, id: string, input: ArchiveBankAccountInput, archive: boolean) {
  requireOwner(ctx);
  const accountId = uuidSchema.parse(id).toLowerCase();
  const parsed = archiveBankAccountSchema.parse(input);
  return applyBankMutation(ctx, archive ? operations[2] : operations[3], accountId, parsed.mutationId, parsed, async tx => {
    const saved = await readAccount(tx, ctx.businessId, accountId);
    checkVersion(saved, parsed.baseVersion);
    if ((saved.archivedAt !== null) === archive) throw conflict(archive ? "Bank account is already archived" : "Bank account is already active");
    if (archive) {
      const selections = await readSelections(tx, ctx.businessId);
      if (selections?.bankAccountId === accountId || selections?.paymentQrBankAccountId === accountId) {
        throw conflict("Clear invoice bank and payment QR selections before archiving this account");
      }
    }
    const now = new Date();
    const [updated] = await tx.update(bankAccounts).set({ archivedAt: archive ? now : null, version: saved.version + 1, updatedAt: now, updatedByUserId: ctx.userId })
      .where(and(eq(bankAccounts.businessId, ctx.businessId), eq(bankAccounts.id, accountId), eq(bankAccounts.version, parsed.baseVersion))).returning();
    if (!updated) throw conflict("Bank account changed while updating");
    return { account: accountFor(updated, saved.openingEntry ? {
      ...saved.openingEntry, createdAt: new Date(saved.openingEntry.createdAt),
    } : null), op: "update" };
  });
}

export const archiveBankAccount = (ctx: RequestContext, id: string, input: ArchiveBankAccountInput) => changeArchive(ctx, id, input, true);
export const restoreBankAccount = (ctx: RequestContext, id: string, input: ArchiveBankAccountInput) => changeArchive(ctx, id, input, false);

export async function getBankAccountPaymentQr(ctx: RequestContext, id: string) {
  const { bankAccount } = await getBankAccount(ctx, id);
  if (bankAccount.archivedAt !== null) throw notFound("Bank account is archived");
  if (!bankAccount.upiId) throw badRequest("A UPI ID is required for a payment QR");
  const payeeName = bankAccount.details?.accountHolderName ?? bankAccount.name;
  const qr = await createUpiPaymentQr({ upiId: bankAccount.upiId, payeeName });
  return paymentQrResponseSchema.parse({ paymentQr: {
    bankAccountId: bankAccount.id, accountVersion: bankAccount.version, upiId: bankAccount.upiId,
    payeeName, ...qr, verification: "unverified",
  } });
}
