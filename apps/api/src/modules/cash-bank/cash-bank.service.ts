import {
  cashBankEntryResponseSchema,
  cashBankEntrySchema,
  CASH_IN_HAND,
  type CashBankEntry,
  type cashBankStatementQuerySchema,
  type createCashBankEntrySchema,
} from "@pos/contracts";
import { cashBankEntryProblem, readCashBankStatement, readCashBankSummary, type CashBankSources } from "@pos/api-client";
import { and, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { cashBankEntries } from "../../db/schema/cash-bank.ts";
import { postedTransactions, transactionCancellations } from "../../db/schema/transactions.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest, conflict } from "../../http/errors.ts";
import { readAllBankAccounts } from "../bank-accounts/bank-accounts.service.ts";

const indiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const key = (bankAccountId: string | null) => bankAccountId ?? CASH_IN_HAND;
const column = (account: string | null) => account === null || account === CASH_IN_HAND ? null : account;

const entryFor = (row: typeof cashBankEntries.$inferSelect): CashBankEntry => cashBankEntrySchema.parse({
  id: row.id, kind: row.kind, account: key(row.bankAccountId), toAccount: row.kind === "transfer" ? key(row.toBankAccountId) : null,
  amountPaise: row.amountPaise, date: row.date, remarks: row.remarks, createdAt: row.createdAt.toISOString(), createdByUserId: row.createdByUserId,
});

export async function readCashBankEntries(tx: Tx, businessId: string) {
  return (await tx.select().from(cashBankEntries).where(eq(cashBankEntries.businessId, businessId))).map(entryFor);
}

/**
 * Everything a statement is derived from.
 * shortcut: reads every money document of the business per request; add a date-bounded
 * or cached read when statements get slow for large shops.
 */
async function readSources(tx: Tx, businessId: string): Promise<CashBankSources> {
  const [documents, cancellations, banks, entries] = await Promise.all([
    tx.select({ document: postedTransactions.document }).from(postedTransactions)
      .where(and(eq(postedTransactions.businessId, businessId), inArray(postedTransactions.kind, ["sale", "purchase", "payment-in", "payment-out"]))),
    tx.select({ id: transactionCancellations.id, transactionId: transactionCancellations.transactionId, date: transactionCancellations.date })
      .from(transactionCancellations).where(eq(transactionCancellations.businessId, businessId)),
    readAllBankAccounts(tx, businessId),
    readCashBankEntries(tx, businessId),
  ]);
  return {
    transactions: documents.map((row) => row.document),
    cancellations: new Map(cancellations.map((row) => [row.transactionId, { id: row.id, date: row.date }])),
    banks, entries,
  };
}

// Balances reveal the business's money position, so reads are owner-only like writes.
function read<T>(ctx: RequestContext, work: (tx: Tx) => Promise<T>) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    await requireCurrentMember(tx, ctx, true);
    return work(tx);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export const getCashBankSummary = (ctx: RequestContext) => read(ctx, async (tx) => readCashBankSummary(await readSources(tx, ctx.businessId)));

export function getCashBankStatement(ctx: RequestContext, query: z.output<typeof cashBankStatementQuerySchema>) {
  return read(ctx, async (tx) => {
    const sources = await readSources(tx, ctx.businessId);
    if (query.account !== CASH_IN_HAND && !sources.banks.some((bank) => bank.id === query.account)) throw badRequest("Choose a bank account of this business");
    return readCashBankStatement(sources, query);
  });
}

export function createCashBankEntry(ctx: RequestContext, request: z.output<typeof createCashBankEntrySchema>) {
  return writeTenantResource(ctx, "cash-bank.entry.v1", request.id, request, cashBankEntryResponseSchema, async (tx) => {
    const [banks, entries] = await Promise.all([readAllBankAccounts(tx, ctx.businessId), readCashBankEntries(tx, ctx.businessId)]);
    const problem = cashBankEntryProblem(request, { banks, entries }, indiaToday());
    if (problem) throw problem.kind === "conflict" ? conflict(problem.message) : badRequest(problem.message);
    const [row] = await tx.insert(cashBankEntries).values({
      id: request.id, businessId: ctx.businessId, kind: request.kind, bankAccountId: column(request.account),
      toBankAccountId: request.kind === "transfer" ? column(request.toAccount) : null, amountPaise: request.amountPaise,
      date: request.date, remarks: request.remarks, createdByUserId: ctx.userId,
    }).onConflictDoNothing().returning();
    if (!row) throw conflict("This entry ID is already in use, or Cash in hand already has an opening");
    const entry = entryFor(row);
    // Entries are immutable facts, so the event carries the whole entry.
    return { response: { entry }, events: [{ entity: "cash-bank-entry", entityId: row.id, op: "create" as const, version: 1, payload: entry }] };
  });
}
