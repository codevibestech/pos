import { defaultQuotationPreferences, type QuotationPreferences, type VoucherQuickSettingsDraft } from '@pos/contracts';
import { formatQuotationNumber, invoiceDueDate, mulDiv, sumPaise } from '@pos/domain';
import type { SalesInvoiceDetailData } from '../../index.ts';
import { currentDemoVoucher, type DemoSalesInvoice, type DemoVoucherRecord, type PaymentInSnapshot, type SalesReturnSnapshot } from '../sales/salesVoucherPreview.ts';
import { quoteTotals } from '../quotations/quotationViewModel.ts';
import { uuidv7 } from 'uuidv7';
import { emptyQuotation, quotationToday, type createQuotationDemo } from './quotationDemo.ts';

type Numbering = VoucherQuickSettingsDraft['numbering'];
type Numbered = { number: string; date: string };

function createPreviewRecords<T>(read: (value: T) => Numbered) {
  const records = new Map<string, DemoVoucherRecord<T>>();
  const values = () => Array.from(records.values());
  const numberTaken = (number: string, excludingId?: string) => values().some(row =>
    row.id !== excludingId && read(currentDemoVoucher(row)).number.toLowerCase() === number.trim().toLowerCase());
  const suggest = (numbering: Numbering) => {
    let sequence = Number(numbering?.sequence ?? 1);
    const format = () => numbering ? formatQuotationNumber(numbering.prefix, sequence, numbering.sequence.length) : String(sequence);
    while (numberTaken(format())) sequence++;
    return format();
  };
  const append = (value: T, id: string, previous: DemoVoucherRecord<T> | undefined, action: 'created' | 'updated' | 'deleted') => {
    const versions = previous?.versions ?? [];
    const entry = { id: uuidv7(), version: String(versions.length + 1) + '.0', at: new Date().toISOString(),
      actorName: 'Demo user', action, snapshot: value };
    records.set(id, { id, versions: [...versions, entry], deleted: action === 'deleted' });
    return id;
  };
  return {
    values, numberTaken, suggest,
    seed: (id: string, snapshot: T) => append(snapshot, id, undefined, 'created'),
    save(value: T, id?: string, version?: string) {
      const previous = id ? records.get(id) : undefined;
      if (id && (!previous || previous.deleted || previous.versions.at(-1)?.id !== version))
        throw new Error('This voucher changed. Reopen it before saving.');
      if (numberTaken(read(value).number, id)) throw new Error('This voucher number already exists.');
      return append(value, id ?? uuidv7(), previous, id ? 'updated' : 'created');
    },
    remove(id: string) {
      const previous = records.get(id);
      if (!previous || previous.deleted) return false;
      append(currentDemoVoucher(previous), id, previous, 'deleted');
      return true;
    },
  };
}

export function createSalesVoucherDemo(directory: ReturnType<typeof createQuotationDemo>) {
  const payment = createPreviewRecords<PaymentInSnapshot>(value => value);
  const returns = createPreviewRecords<SalesReturnSnapshot>(value => value.draft);
  let paymentNumbering: Numbering = null;
  let returnPreferences: QuotationPreferences = defaultQuotationPreferences;
  const day = quotationToday();
  const { contacts, records } = directory.getSnapshot();
  const retail = contacts[0]!;
  const studio = contacts[1]!;
  const sample = records.find(row => row.id === 'sample-quotation')!.versions[0]!.snapshot.draft;
  const sampleLine = sample.lines[0]!;
  const dateBefore = (days: number) => {
    const date = new Date(day + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() - days);
    return date.toISOString().slice(0, 10);
  };
  const invoice = (number: string, partyId: string, date: string, qtyMilli: number, termsDays?: number): DemoSalesInvoice => {
    const lines = [{ ...sampleLine, description: '', qtyMilli }];
    const total = quoteTotals({ ...sample, lines }).totalPaise;
    return { id: 'demo-sale-' + number, number, partyId, date, dueDate: termsDays === undefined ? null : invoiceDueDate(date, termsDays),
      total, balance: total, supplyType: sample.supplyType, lines };
  };
  const invoices = [invoice('INV-101', retail.id, dateBefore(10), 5000), invoice('INV-102', retail.id, dateBefore(3), 3000, 7),
    invoice('INV-103', studio.id, dateBefore(7), 2000, 14)];
  const first = invoices[0]!;
  payment.seed('sample-payment-settled', {
    number: '1', date: dateBefore(2), partyId: retail.id, party: retail, received: 25000, discount: 0, mode: 'Cash',
    notes: 'Sample part payment', allocations: [{ invoiceId: first.id, received: 25000, discount: 0 }], invoices: [first],
  });
  payment.seed('sample-payment-advance', {
    number: '2', date: day, partyId: studio.id, party: studio, received: 18000, discount: 0, mode: 'UPI',
    notes: 'Sample advance', allocations: [], invoices: [],
  });
  const returnDraft = {
    ...emptyQuotation(day, '1'), terms: '', party: studio, shippingAddress: studio.shippingAddress,
    lines: [{ ...sampleLine, description: '', qtyMilli: 1000 }],
  };
  const totals = quoteTotals(returnDraft);
  returns.seed('sample-sales-return', { draft: returnDraft, totals, invoiceId: '', refund: { amount: totals.totalPaise, mode: 'Cash' } });

  function paymentInvoices(excludingId?: string) {
    const received = payment.values().filter(row => !row.deleted && row.id !== excludingId).flatMap(row => currentDemoVoucher(row).allocations);
    const credits = returns.values().filter(row => !row.deleted).map(currentDemoVoucher);
    return invoices.map(invoice => ({ ...invoice, balance: Math.max(0, sumPaise([invoice.total,
      ...received.filter(row => row.invoiceId === invoice.id).flatMap(row => [-row.received, -row.discount]),
      ...credits.filter(row => row.invoiceId === invoice.id).map(row => -row.totals.totalPaise),
    ])) }));
  }
  function returnInvoices(excludingId?: string) {
    const returned = returns.values().filter(row => !row.deleted && row.id !== excludingId).map(currentDemoVoucher);
    return invoices.map(invoice => ({
      ...invoice, lines: invoice.lines.flatMap(line => {
        const qtyMilli = sumPaise([line.qtyMilli, ...returned.filter(row => row.invoiceId === invoice.id)
          .flatMap(row => row.draft.lines.filter(item => item.itemId === line.itemId).map(item => -item.qtyMilli))]);
        if (qtyMilli <= 0) return [];
        const discount = line.discount.type === 'amount'
          ? { ...line.discount, amountPaise: mulDiv(line.discount.amountPaise, qtyMilli, line.qtyMilli) } : line.discount;
        return [{ ...line, qtyMilli, discount }];
      }),
    }));
  }
  function invoiceDetail(id: string) {
    const invoice = paymentInvoices().find(row => row.id === id);
    if (!invoice) return undefined;
    const party = contacts.find(row => row.id === invoice.partyId)!;
    const totals = quoteTotals({ ...sample, lines: invoice.lines, supplyType: invoice.supplyType });
    const settledPaise = sumPaise([invoice.total, -invoice.balance]);
    const data: SalesInvoiceDetailData = {
      status: invoice.balance === 0 ? 'paid' : settledPaise > 0 ? 'partial' : 'unpaid',
      settledPaise, remainingPaise: invoice.balance,
      transaction: {
        number: invoice.number, date: invoice.date, dueDate: invoice.dueDate,
        partyNameSnapshot: party.name, partyAddressSnapshot: party.address,
        createdAt: invoice.date + 'T00:00:00Z', note: '', shippingAddressSnapshot: null, payments: [], totals,
        lines: invoice.lines.map((line, index) => ({
          id: line.itemId, nameSnapshot: line.name, hsnSnapshot: line.hsn || null,
          qtyMilli: line.qtyMilli, unitSnapshot: line.unit, ratePaise: line.ratePaise,
          discountPaise: totals.lines[index]!.discountPaise, totalPaise: totals.lines[index]!.totalPaise,
        })),
      },
    };
    const history = payment.values().flatMap(record => {
      if (record.deleted) return [];
      const receipt = currentDemoVoucher(record);
      const allocation = receipt.allocations.find(row => row.invoiceId === id);
      return allocation ? [{ id: record.id, number: receipt.number, date: receipt.date, mode: receipt.mode,
        amountPaise: allocation.received, discountPaise: allocation.discount }] : [];
    }).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    return { data, history };
  }

  const listeners = new Set<() => void>();
  const snapshot = () => ({ payments: payment.values(), returns: returns.values(), paymentNumbering, returnPreferences });
  let data = snapshot();
  const publish = () => { data = snapshot(); listeners.forEach(listener => listener()); };
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => data,
    invoiceNumber: (id: string) => invoices.find(row => row.id === id)?.number ?? '',
    invoiceDetail,
    paymentInvoices, returnInvoices,
    paymentNumber: () => payment.suggest(paymentNumbering),
    returnNumber: () => returns.suggest(returnPreferences.numbering),
    paymentNumberTaken: payment.numberTaken,
    returnNumberTaken: returns.numberTaken,
    savePayment(value: PaymentInSnapshot, id?: string, version?: string) {
      const result = payment.save(value, id, version);
      publish();
      return result;
    },
    saveReturn(value: SalesReturnSnapshot, id?: string, version?: string) {
      const result = returns.save(value, id, version);
      publish();
      return result;
    },
    remove(kind: 'payment' | 'return', id: string) {
      if (!(kind === 'payment' ? payment : returns).remove(id)) return false;
      publish();
      return true;
    },
    setPaymentNumbering(value: Numbering) { paymentNumbering = value; publish(); return payment.suggest(value); },
    setReturnPreferences(value: QuotationPreferences) { returnPreferences = value; publish(); return returns.suggest(value.numbering); },
  };
}

