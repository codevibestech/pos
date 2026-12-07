import { z } from 'zod';
import { calendarDaySchema } from './payment-preview.ts';

export const PAYMENT_IN_PATH = '/app/home/vouchers/payment_in';
export const SALES_RETURNS_PATH = '/app/home/vouchers/credit_note';
export const SALES_VOUCHER_PAYMENT_MODES = ['Cash', 'UPI', 'Card', 'Netbanking', 'Bank Transfer', 'Cheque'] as const;
export const salesVoucherPaymentModeSchema = z.enum(SALES_VOUCHER_PAYMENT_MODES);
export type SalesVoucherPaymentMode = z.infer<typeof salesVoucherPaymentModeSchema>;

// Preview values are independent of the posted transaction contract.
const previewAmount = z.number().int('Enter a valid amount with up to two decimal places.').min(0).max(999_999_999_999);
export const paymentInPreviewSchema = z.object({
  number: z.string().trim().min(1, 'Enter a payment number.').max(64),
  date: calendarDaySchema,
  partyId: z.string().min(1, 'Choose a party.'),
  received: previewAmount.gt(0, 'Enter an amount greater than zero.'),
  discount: previewAmount,
  mode: salesVoucherPaymentModeSchema,
  notes: z.string().trim().max(4000),
  allocations: z.array(z.object({ invoiceId: z.string().min(1), received: previewAmount, discount: previewAmount })).max(100),
});
export const salesReturnRefundPreviewSchema = z.object({ amount: previewAmount, mode: salesVoucherPaymentModeSchema });
export const salesReturnManualAmountSchema = previewAmount.gt(0, 'Enter a positive total amount or add a return item.');
export type PaymentInPreview = z.infer<typeof paymentInPreviewSchema>;
export type SalesReturnRefundPreview = z.infer<typeof salesReturnRefundPreviewSchema>;
