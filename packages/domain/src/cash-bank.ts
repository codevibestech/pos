import { sumPaise } from "./money.ts";

/** A portable cash/bank movement, independent of transport and storage. */
export type CashAccountMovement = {
  kind: "add" | "reduce" | "transfer";
  sourceId: string;
  destinationId: string;
  amountPaise: number;
};

/** Transfer legs cancel across accounts; positive is received, negative is paid. */
export function cashAccountEffect(movement: CashAccountMovement, accountId: string): number {
  if (!Number.isSafeInteger(movement.amountPaise) || movement.amountPaise <= 0)
    throw new RangeError("Expected positive safe integer paise");
  if (
    movement.kind === "transfer" &&
    (!movement.destinationId || movement.destinationId === movement.sourceId)
  )
    throw new RangeError("Transfer requires different accounts");
  if (accountId === movement.sourceId)
    return movement.kind === "add" ? movement.amountPaise : -movement.amountPaise;
  return movement.kind === "transfer" && accountId === movement.destinationId
    ? movement.amountPaise
    : 0;
}

/**
 * One signed money fact on one cash/bank account (DWP-040): received is positive,
 * paid is negative. `account` is "cash" or a bank account ID. Facts on a day sort by
 * `rank` (openings first), then `order` (UUIDv7 source IDs sort by creation time).
 */
export type CashBankFact = {
  id: string;
  account: string;
  date: string;
  rank: number;
  order: string;
  amountPaise: number;
};
export type CashBankStatement<T extends CashBankFact> = {
  /** Balance from every fact dated before `from`. */
  openingBalancePaise: number;
  rows: (T & { balancePaise: number })[];
  receivedPaise: number;
  paidPaise: number;
  closingBalancePaise: number;
};
const chronological = (a: CashBankFact, b: CashBankFact) =>
  a.date.localeCompare(b.date) || a.rank - b.rank || a.order.localeCompare(b.order) || a.id.localeCompare(b.id);

/** Running statement of one account. Balances are derived from the facts, never stored. */
export function cashBankStatement<T extends CashBankFact>(
  facts: readonly T[],
  account: string,
  from?: string,
  to?: string,
): CashBankStatement<T> {
  let balance = 0, opening = 0, received = 0, paid = 0;
  const rows: (T & { balancePaise: number })[] = [];
  for (const fact of facts.filter((row) => row.account === account && (!to || row.date <= to)).sort(chronological)) {
    if (!Number.isSafeInteger(fact.amountPaise)) throw new RangeError("Expected safe integer paise");
    balance = sumPaise([balance, fact.amountPaise]);
    if (from && fact.date < from) {
      opening = balance;
      continue;
    }
    if (fact.amountPaise > 0) received = sumPaise([received, fact.amountPaise]);
    else paid = sumPaise([paid, -fact.amountPaise]);
    rows.push({ ...fact, balancePaise: balance });
  }
  return { openingBalancePaise: opening, rows, receivedPaise: received, paidPaise: paid, closingBalancePaise: balance };
}

/** Current balance of every account that has facts. */
export function cashBankBalances(facts: readonly CashBankFact[]): Map<string, number> {
  const balances = new Map<string, number>();
  for (const fact of facts) balances.set(fact.account, sumPaise([balances.get(fact.account) ?? 0, fact.amountPaise]));
  return balances;
}
