import { mulDiv, sumPaise } from './money.ts';

export const transactionDirections = {
  sale: { balance: 1, stock: -1 },
  purchase: { balance: -1, stock: 1 },
  'sales-return': { balance: -1, stock: 1 },
  'purchase-return': { balance: 1, stock: -1 },
  'payment-in': { balance: -1, stock: 0 },
  'payment-out': { balance: 1, stock: 0 },
} as const;

/** Signed party posting. Positive means receivable, negative means payable. */
export function transactionBalanceEffect(kind: keyof typeof transactionDirections, amountPaise: number): number {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) throw new RangeError('Expected nonnegative safe integer paise');
  return transactionDirections[kind].balance * amountPaise;
}

/** Cumulative proration makes partial returns add back to the original exactly. */
export function returnedAmount(original: number, originalQty: number, priorQty: number, qty: number): number {
  if (![original, originalQty, priorQty, qty].every(Number.isSafeInteger) || originalQty <= 0 || priorQty < 0 || qty <= 0 || BigInt(priorQty) + BigInt(qty) > BigInt(originalQty)) {
    throw new RangeError('Invalid return quantity');
  }
  return sumPaise([mulDiv(original, priorQty + qty, originalQty), -mulDiv(original, priorQty, originalQty)]);
}
