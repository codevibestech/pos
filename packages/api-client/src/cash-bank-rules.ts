import * as C from "@pos/contracts";
import { cashBankBalances, cashBankStatement, sumPaise, type CashBankFact } from "@pos/domain";

/** The saved facts a Cash & Bank statement is derived from; the API and desktop read the same shapes. */
export type CashBankSources = {
  transactions: readonly Pick<C.PostedTransaction, "id" | "kind" | "number" | "date" | "partyNameSnapshot" | "payments">[];
  /** Cancellation (reversal) of a posted document, keyed by the document's ID. */
  cancellations: ReadonlyMap<string, { id: string; date: string }>;
  banks: readonly Pick<C.BankAccount, "id" | "name" | "archivedAt" | "openingEntry">[];
  entries: readonly C.CashBankEntry[];
};
type Fact = CashBankFact & Omit<C.CashBankRow, "id" | "date" | "receivedPaise" | "paidPaise" | "balancePaise">;
export type CashBankRuleProblem = { kind: "invalid" | "conflict"; message: string };

// Money received on sales and Payment In; paid on purchases and Payment Out. Returns carry no payments.
const direction: Partial<Record<C.PostedTransaction["kind"], 1 | -1>> = { sale: 1, "payment-in": 1, purchase: -1, "payment-out": -1 };

export function cashBankFacts(sources: CashBankSources): Fact[] {
  const facts: Fact[] = [];
  const fact = (row: Omit<Fact, "rank" | "order" | "number" | "partyName" | "mode" | "remarks"> & Partial<Fact>): Fact => ({
    rank: row.type === "opening" ? 0 : row.type === "opening-correction" ? 1 : 2, order: row.sourceId,
    number: null, partyName: null, mode: null, remarks: "", ...row,
  });
  for (const bank of sources.banks)
    if (bank.openingEntry) facts.push(fact({ id: bank.openingEntry.id, sourceId: bank.openingEntry.id, type: "opening",
      account: bank.id, date: bank.openingEntry.asOfDate, amountPaise: bank.openingEntry.amountPaise }));
  for (const document of sources.transactions) {
    const sign = direction[document.kind];
    if (!sign) continue;
    const cancelled = sources.cancellations.get(document.id);
    document.payments.forEach((payment, index) => {
      const shared = { account: payment.bankAccountId ?? C.CASH_IN_HAND, sourceId: document.id, number: document.number,
        partyName: document.partyNameSnapshot, mode: payment.mode };
      facts.push(fact({ ...shared, id: document.id + ":" + index, type: document.kind as Fact["type"], date: document.date,
        amountPaise: sign * payment.amountPaise }));
      // The original row stays; the cancellation date carries the reversal.
      if (cancelled) facts.push(fact({ ...shared, id: document.id + ":" + index + ":cancelled", type: "cancelled",
        order: cancelled.id, date: cancelled.date, amountPaise: -sign * payment.amountPaise }));
    });
  }
  for (const entry of sources.entries) {
    const shared = { sourceId: entry.id, date: entry.date, remarks: entry.remarks };
    if (entry.kind === "transfer") {
      facts.push(fact({ ...shared, id: entry.id + ":out", type: "transfer-out", account: entry.account, amountPaise: -entry.amountPaise }));
      facts.push(fact({ ...shared, id: entry.id + ":in", type: "transfer-in", account: entry.toAccount!, amountPaise: entry.amountPaise }));
    } else facts.push(fact({ ...shared, id: entry.id, account: entry.account,
      type: entry.kind === "cash-opening" ? "opening" : entry.kind,
      amountPaise: entry.kind === "reduce" ? -entry.amountPaise : entry.amountPaise }));
  }
  return facts;
}

export function readCashBankStatement(sources: CashBankSources, query: { account: string; from?: string | undefined; to?: string | undefined }): C.CashBankStatement {
  const result = cashBankStatement(cashBankFacts(sources), query.account, query.from, query.to);
  return C.cashBankStatementSchema.parse({
    account: query.account, from: query.from ?? null, to: query.to ?? null,
    openingBalancePaise: result.openingBalancePaise, receivedPaise: result.receivedPaise, paidPaise: result.paidPaise,
    closingBalancePaise: result.closingBalancePaise,
    rows: result.rows.map(({ id, sourceId, type, date, number, partyName, mode, remarks, amountPaise, balancePaise }) => ({
      id, sourceId, type, date, number, partyName, mode, remarks, balancePaise,
      receivedPaise: Math.max(amountPaise, 0), paidPaise: Math.max(-amountPaise, 0),
    })),
  });
}

const openingOf = (sources: CashBankSources, account: string) => account === C.CASH_IN_HAND
  ? sources.entries.find((entry) => entry.kind === "cash-opening")?.date ?? null
  : sources.banks.find((bank) => bank.id === account)?.openingEntry?.asOfDate ?? null;

export function readCashBankSummary(sources: CashBankSources): C.CashBankSummary {
  const balances = cashBankBalances(cashBankFacts(sources));
  const accounts = [
    { account: C.CASH_IN_HAND, name: "Cash in hand", archived: false },
    ...[...sources.banks].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      .map((bank) => ({ account: bank.id, name: bank.name, archived: bank.archivedAt !== null })),
  ].map((row) => ({ ...row, balancePaise: balances.get(row.account) ?? 0, openingDate: openingOf(sources, row.account) }));
  return C.cashBankSummarySchema.parse({ accounts, totalPaise: sumPaise(accounts.map((row) => row.balancePaise)) });
}

/** Server and offline checks for a new entry, against the business's current facts. */
export function cashBankEntryProblem(
  entry: Pick<C.CashBankEntry, "id" | "kind" | "account" | "toAccount" | "date">,
  sources: Pick<CashBankSources, "banks" | "entries">,
  today: string,
): CashBankRuleProblem | null {
  if (entry.date > today) return { kind: "invalid", message: "Choose today or an earlier date." };
  for (const account of [entry.account, entry.toAccount])
    if (account && account !== C.CASH_IN_HAND && !sources.banks.some((bank) => bank.id === account && bank.archivedAt === null))
      return { kind: "conflict", message: "Choose an active bank account. This account was removed or archived." };
  if (entry.kind === "cash-opening" && sources.entries.some((row) => row.kind === "cash-opening" && row.id !== entry.id))
    return { kind: "conflict", message: "Cash in hand already has an opening. Record an opening correction instead." };
  if (entry.kind === "opening-correction") {
    const opening = openingOf({ ...sources, transactions: [], cancellations: new Map() }, entry.account);
    if (!opening) return { kind: "conflict", message: "This account has no opening to correct. Add or reduce money instead." };
    if (entry.date !== opening) return { kind: "invalid", message: "Date an opening correction on the opening's date, " + opening + "." };
  }
  return null;
}
