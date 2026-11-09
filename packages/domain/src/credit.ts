import { sumPaise } from './money.ts';

/** Only additional unpaid sales consume credit. Null means no configured limit. */
export function exceedsCreditLimit(balancePaise: number, additionalReceivablePaise: number, limitPaise: number | null): boolean {
  if (!Number.isSafeInteger(balancePaise) || !Number.isSafeInteger(additionalReceivablePaise) || additionalReceivablePaise < 0 ||
      (limitPaise !== null && (!Number.isSafeInteger(limitPaise) || limitPaise < 0))) throw new RangeError('Invalid credit amounts');
  if (limitPaise === null || additionalReceivablePaise === 0) return false;
  return sumPaise([balancePaise, additionalReceivablePaise]) > limitPaise;
}

export const AGEING_BUCKETS = [
  { id: 'undated', minDays: null, maxDays: null },
  { id: 'upcoming', minDays: null, maxDays: -1 },
  { id: 'due-today', minDays: 0, maxDays: 0 },
  { id: 'overdue-1-15', minDays: 1, maxDays: 15 },
  { id: 'overdue-16-30', minDays: 16, maxDays: 30 },
  { id: 'overdue-31-plus', minDays: 31, maxDays: null },
] as const;
export type AgeingBucket = typeof AGEING_BUCKETS[number]['id'];
export function ageingBucket(daysPastDue: number | null): AgeingBucket {
  if (daysPastDue === null) return 'undated';
  if (!Number.isSafeInteger(daysPastDue)) throw new RangeError('Expected whole calendar days');
  const bucket = AGEING_BUCKETS.find(value => value.id !== 'undated' && (value.minDays === null || daysPastDue >= value.minDays) && (value.maxDays === null || daysPastDue <= value.maxDays));
  return bucket!.id;
}
