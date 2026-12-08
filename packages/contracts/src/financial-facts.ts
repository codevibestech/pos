import { z } from 'zod';
import { uuidSchema } from './primitives.ts';
import { calendarDaySchema } from './payment-preview.ts';
import { invoiceHistoryResponseSchema, transactionCancellationSchema } from './transactions.ts';

const timestamp = z.string().datetime({ offset: true });
export const invoiceRevisionFactSchema = invoiceHistoryResponseSchema.shape.revisions.element.extend({ transactionId: uuidSchema });
export const cancellationFactSchema = transactionCancellationSchema.extend({ transactionId: uuidSchema, createdAt: timestamp });
export const allocationFactSchema = z.object({
  id: uuidSchema, paymentId: uuidSchema, transactionId: uuidSchema,
  amountPaise: z.number().int().safe().positive(), date: calendarDaySchema.nullable(), createdAt: timestamp,
}).strict();
// Legacy invoices establish accounting history; absent issue dates remain unknown.
export const legacyInvoiceFactSchema = z.object({
  id: uuidSchema, partyId: uuidSchema.nullable(), number: z.string(), reversesId: uuidSchema.nullable(),
  issuedAt: timestamp.nullable(), createdAt: timestamp,
  itemIds: z.array(uuidSchema).optional(),
}).strict();
