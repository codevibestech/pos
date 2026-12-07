import type { PaymentInPreview, QuotationContact, QuotationDraft, SalesReturnRefundPreview } from '@pos/contracts';
import type { QuotationSnapshot } from '../quotations/quotationViewModel.ts';

export type DemoSalesInvoice = {
  id: string;
  number: string;
  partyId: string;
  date: string;
  dueDate: string | null;
  total: number;
  balance: number;
  supplyType: QuotationDraft['supplyType'];
  lines: QuotationDraft['lines'];
};

export type SalesReturnSettlement = { invoiceId: string; refund: SalesReturnRefundPreview; manualAmountPaise?: number | undefined };
export type SalesReturnSnapshot = QuotationSnapshot & SalesReturnSettlement;
export type PaymentInSnapshot = PaymentInPreview & {
  party: QuotationContact;
  invoices: DemoSalesInvoice[];
};

export type DemoVoucherVersion<T> = {
  id: string;
  version: string;
  at: string;
  actorName: string;
  action: 'created' | 'updated' | 'deleted';
  snapshot: T;
};
export type DemoVoucherRecord<T> = { id: string; versions: DemoVoucherVersion<T>[]; deleted: boolean };
export const currentDemoVoucher = <T>(record: DemoVoucherRecord<T>) => record.versions.at(-1)!.snapshot;

