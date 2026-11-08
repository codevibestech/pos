import { z } from 'zod';
import { calendarDaySchema } from './payment-preview.ts';
import { uuidSchema } from './primitives.ts';

const paise = z.number().int().nonnegative().safe();
const count = z.number().int().nonnegative().safe();
export const financialReportQuerySchema = z.object({
  asOfDate: calendarDaySchema.optional(), direction: z.enum(['receivable', 'payable']).default('receivable'),
  partyId: uuidSchema.optional(), categoryId: uuidSchema.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1), perPage: z.coerce.number().int().min(1).max(100).default(25),
}).strict();
const buckets = z.object({
  undated: paise, upcoming: paise, 'due-today': paise,
  'overdue-1-15': paise, 'overdue-16-30': paise, 'overdue-31-plus': paise,
}).strict();
export const financialReportSummarySchema = z.object({
  invoiceCount: count, partyCount: count, totalOutstandingPaise: paise, overduePaise: paise,
  unallocatedPaymentPaise: paise, buckets,
}).strict();
const metadata = z.object({
  scope: z.literal('posted-invoices'), asOfDate: calendarDaySchema, direction: z.enum(['receivable', 'payable']),
  page: z.number().int().positive(), perPage: z.number().int().positive(), totalCount: count,
  summary: financialReportSummarySchema,
}).strict();
export const outstandingResponseSchema = metadata.extend({
  invoices: z.array(z.object({
    transactionId: uuidSchema, partyId: uuidSchema, partyName: z.string(), number: z.string(), date: calendarDaySchema,
    dueDate: calendarDaySchema.nullable(), daysPastDue: z.number().int().nullable(),
    totalPaise: paise, initialPaidPaise: paise, allocatedPaise: paise, returnedPaise: paise, outstandingPaise: paise,
  }).strict()),
}).strict();
export const ageingResponseSchema = metadata.extend({
  parties: z.array(z.object({ partyId: uuidSchema, partyName: z.string(), invoiceCount: count, totalOutstandingPaise: paise, buckets }).strict()),
}).strict();
export type FinancialReportQuery = z.input<typeof financialReportQuerySchema>;
