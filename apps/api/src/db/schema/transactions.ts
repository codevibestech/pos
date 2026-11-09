import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, jsonb, pgTable, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { PostedTransaction } from '@pos/contracts';
import { businesses } from './businesses.ts';
import { parties } from './parties.ts';
import { createdAt, paise } from './_shared.ts';

/** Immutable source facts. Current status, settlement and balances are derived. */
export const postedTransactions = pgTable('posted_transactions', {
  id: uuid('id').primaryKey(), businessId: uuid('business_id').notNull().references(() => businesses.id),
  partyId: uuid('party_id').notNull(), kind: text('kind').notNull(), number: text('number').notNull(),
  date: date('date', { mode: 'string' }).notNull(), sourceId: uuid('source_id'),
  document: jsonb('document').$type<PostedTransaction>().notNull(), createdAt: createdAt(),
}, table => [
  unique('posted_transactions_business_id_id_uq').on(table.businessId, table.id),
  uniqueIndex('posted_transactions_number_uq').on(table.businessId, table.kind, table.number),
  foreignKey({ columns: [table.businessId, table.partyId], foreignColumns: [parties.businessId, parties.id] }),
  index('posted_transactions_party_date_idx').on(table.businessId, table.partyId, table.date),
  check('posted_transactions_kind_valid', sql`${table.kind} IN ('sale','purchase','sales-return','purchase-return','payment-in','payment-out')`),
]);
export const transactionCancellations = pgTable('transaction_cancellations', {
  id: uuid('id').primaryKey(), businessId: uuid('business_id').notNull().references(() => businesses.id),
  transactionId: uuid('transaction_id').notNull(), date: date('date', { mode: 'string' }).notNull(), reason: text('reason').notNull(), createdAt: createdAt(),
}, table => [
  unique('transaction_cancellations_once_uq').on(table.businessId, table.transactionId),
  foreignKey({ columns: [table.businessId, table.transactionId], foreignColumns: [postedTransactions.businessId, postedTransactions.id] }),
]);
export const paymentAllocations = pgTable('payment_allocations', {
  id: uuid('id').primaryKey(), businessId: uuid('business_id').notNull().references(() => businesses.id),
  paymentId: uuid('payment_id').notNull(), transactionId: uuid('transaction_id').notNull(),
  amountPaise: paise('amount_paise').notNull(),
  // Legacy allocations retain an unknown effective date and use creation date.
  date: date('date', { mode: 'string' }), createdAt: createdAt(),
}, table => [
  foreignKey({ columns: [table.businessId, table.paymentId], foreignColumns: [postedTransactions.businessId, postedTransactions.id] }),
  foreignKey({ columns: [table.businessId, table.transactionId], foreignColumns: [postedTransactions.businessId, postedTransactions.id] }),
  index('payment_allocations_target_idx').on(table.businessId, table.transactionId),
  index('payment_allocations_payment_idx').on(table.businessId, table.paymentId),
  check('payment_allocations_amount_positive', sql`${table.amountPaise} BETWEEN 1 AND 9007199254740991`),
]);
