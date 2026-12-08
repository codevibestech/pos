import { sumPaise } from "./money.ts";

/** Exact aggregation of scaled stock facts, including cancelling large movements. */
export function sumQuantities(values: Iterable<number>): number {
  return sumPaise(values);
}

/** Dated outstanding amount; standalone advances affect balances only when allocated. */
export function invoiceOutstandingPaise(
  total: number,
  initial: Iterable<number>,
  allocations: Iterable<number>,
  returns: Iterable<number>,
): number {
  return Math.max(
    0,
    sumPaise([total, -sumPaise(initial), -sumPaise(allocations), -sumPaise(returns)]),
  );
}
