import { defaultQuotationPreferences, inventoryItemSchema, quotationPreferencesSchema, type QuotationCatalogueItem, type QuotationDirectoryContact, type QuotationDraft, type QuotationPreferences } from '@pos/contracts';
import { formatQuotationNumber, invoiceDueDate } from '@pos/domain';
import type { InvoiceItemCatalog } from '../../quotations.ts';
import { currentQuotation, quoteTotals, type QuotationRecord, type QuotationSnapshot } from '../quotations/quotationViewModel.ts';

const indiaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
export const quotationToday = () => indiaDate.format(new Date());

const station = 'a8f21498-1d05-4a76-8f9c-7763a43dc8b0';
const services = '713d75a4-06bd-4b38-85d2-b704892ac32c';
const catalogueGroups = [{ id: station, name: 'Stationery' }, { id: services, name: 'Services' }];
const sampleBusiness = '0230cc36-ec14-4d3a-adfe-178ea291ee09';
const seedTime = '2026-01-01T00:00:00.000Z';

function demoItem(data: QuotationCatalogueItem, id: string, categoryId: string | null, type: 'product' | 'service', stockQtyMilli: number) {
  return inventoryItemSchema.parse({
    id, businessId: sampleBusiness, name: data.name, sku: data.sku || null, hsn: data.hsn || null,
    categoryId, type, unit: data.unit, salePricePaise: data.price, purchasePricePaise: 0,
    gstRateBp: data.gst, cessRateBp: 0, priceIsInclusive: 0, lowStockAtMilli: null,
    version: 1, createdAt: seedTime, updatedAt: seedTime, deletedAt: null, stockQtyMilli, lowStock: false,
  });
}

const sampleItems = [
  demoItem({ name: 'A5 Notebook', sku: 'Q1001', unit: 'PCS', hsn: '4820', price: 15000, gst: 1800 },
    '2ae82b19-4a56-47f3-a62a-2849babe1075', station, 'product', 25000),
  demoItem({ name: 'Desk Organizer', sku: 'Q1002', unit: 'PCS', hsn: '3926', price: 48000, gst: 1800 },
    '8e944c81-c128-499e-969e-f396d60a27d2', station, 'product', 5000),
  demoItem({ name: 'Design Service', sku: 'Q1003', unit: 'HRS', hsn: '9983', price: 85000, gst: 1800 },
    '7067b41c-47a1-40f4-bbe4-bcfc55e297ea', services, 'service', 0),
];
const sampleContacts: QuotationDirectoryContact[] = [
  { id: 'sample-party-1', name: 'Sample Retail', phone: '', address: 'Sample billing address', shippingAddress: 'Sample warehouse', creditDays: 30 },
  { id: 'sample-party-2', name: 'Sample Studio', phone: '', address: 'Sample studio address', shippingAddress: '', creditDays: 7 },
];

export function emptyQuotation(date: string, number: string, preferences: QuotationPreferences = defaultQuotationPreferences): QuotationDraft {
  return {
    number, date, expiresOn: '', party: null, shippingAddress: '', supplyType: 'intra',
    lines: [], charges: [], discount: null, roundOff: false, manualRoundOffPaise: 0,
    notes: '', terms: 'Prices are valid until the stated validity date.', preparedBy: '',
    trackingColumns: preferences.trackingColumns, showPartyPhone: preferences.showPartyPhone,
    customFields: preferences.customFields.map(field => ({ ...field, value: '' })),
    itemCustomFields: preferences.itemCustomFields,
  };
}

export function createQuotationDemo() {
  const records = new Map<string, QuotationRecord>();
  let contacts = sampleContacts;
  let items = sampleItems;
  let preferences = defaultQuotationPreferences;
  let nextNumber = 1;
  let nextInvoice = 1;
  let latest = snapshot();
  const listeners = new Set<() => void>();
  function snapshot() {
    return { records: Array.from(records.values()), contacts, preferences, catalog: { items, categories: catalogueGroups } satisfies InvoiceItemCatalog };
  }
  function publish() {
    latest = snapshot();
    listeners.forEach(listener => listener());
  }
  function getRecord(id: string) {
    const record = records.get(id);
    if (!record || record.deleted) throw new Error('This demo quotation is no longer available.');
    return record;
  }
  function addVersion(record: QuotationRecord, snapshot: QuotationSnapshot, action: QuotationRecord['versions'][number]['action']) {
    const index = record.versions.length;
    const version = { id: crypto.randomUUID(), version: (index + 1) + '.0', at: new Date().toISOString(), actorName: 'Demo user', action, snapshot };
    return { ...record, versions: [...record.versions, version] };
  }
  function numberTaken(number: string, excludingId?: string) {
    return Array.from(records.values()).some(row => row.id !== excludingId &&
      currentQuotation(row).draft.number.toLowerCase() === number.toLowerCase());
  }
  function invoiceNumberTaken(number: string) {
    return Array.from(records.values()).some(record => record.invoice?.snapshot.draft.number.toLowerCase() === number.toLowerCase());
  }
  function save(value: QuotationSnapshot, id?: string, expectedVersion?: string) {
    const record = id ? getRecord(id) : { id: crypto.randomUUID(), versions: [], deleted: false, invoice: null };
    if (record.invoice || (id && record.versions.at(-1)?.id !== expectedVersion)) throw new Error('This quotation changed. Reopen it before saving.');
    if (numberTaken(value.draft.number, record.id))
      throw new Error('This quotation number already exists.');
    records.set(record.id, addVersion(record, value, id ? 'updated' : 'created'));
    if (!id) nextNumber++;
    publish();
    return record.id;
  }

  const today = quotationToday();
  const sample = emptyQuotation(today, 'Q-0001');
  const item = items[0]!;
  const party = contacts[0]!;
  const draft: QuotationDraft = {
    ...sample, party, shippingAddress: party.shippingAddress, expiresOn: invoiceDueDate(today, 30),
    lines: [{ itemId: item.id, name: item.name, unit: item.unit, description: 'Sample stationery order', hsn: item.hsn ?? '',
      qtyMilli: 2000, ratePaise: item.salePricePaise, gstRateBp: item.gstRateBp, cessRateBp: 0, rateIsInclusive: false,
      discount: { type: 'amount', amountPaise: 0 }, batch: '', manufacturedOn: '', expiresOn: '' }],
  };
  const seed = addVersion({ id: 'sample-quotation', versions: [], deleted: false, invoice: null }, { draft, totals: quoteTotals(draft) }, 'created');
  records.set(seed.id, seed);
  nextNumber++;
  latest = snapshot();

  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => latest,
    suggestNumber: () => {
      const used = new Set(latest.records.map(record => currentQuotation(record).draft.number.toLowerCase()));
      const { numbering } = preferences;
      const prefix = numbering?.prefix ?? 'Q-';
      const format = (sequence: number) => formatQuotationNumber(prefix, sequence, numbering?.sequence.length);
      let number = numbering ? Number(numbering.sequence) : nextNumber;
      while (used.has(format(number).toLowerCase())) number++;
      return format(number);
    },
    savePreferences(value: QuotationPreferences) {
      preferences = quotationPreferencesSchema.parse(value);
      publish();
    },
    save,
    numberTaken,
    remove(id: string) {
      const record = getRecord(id);
      if (record.invoice) throw new Error('Converted quotations are kept with their invoices.');
      records.set(id, { ...addVersion(record, currentQuotation(record), 'deleted'), deleted: true });
      publish();
    },
    suggestInvoiceNumber() {
      let sequence = nextInvoice;
      while (invoiceNumberTaken(formatQuotationNumber('DEMO-', sequence))) sequence++;
      return formatQuotationNumber('DEMO-', sequence);
    },
    invoiceNumberTaken,
    convert(id: string, version: string, snapshot: QuotationSnapshot) {
      const record = getRecord(id);
      if (record.invoice) return record.invoice.id;
      if (record.versions.at(-1)?.id !== version) throw new Error('The quotation changed. Review the latest version first.');
      if (invoiceNumberTaken(snapshot.draft.number)) throw new Error('This invoice number already exists.');
      const invoice = { id: crypto.randomUUID(), snapshot };
      records.set(id, { ...addVersion(record, currentQuotation(record), 'converted'), invoice });
      nextInvoice++;
      publish();
      return invoice.id;
    },
    upsertContact(value: QuotationDirectoryContact) {
      contacts = [...contacts.filter(row => row.id !== value.id), value];
      publish();
    },
    addItem(value: QuotationCatalogueItem) {
      if (value.sku && items.some(row => row.sku?.toLowerCase() === value.sku.toLowerCase())) throw new Error('An item already uses this barcode.');
      items = [...items, demoItem(value, crypto.randomUUID(), null, 'product', 0)];
      publish();
    },
  };
}
