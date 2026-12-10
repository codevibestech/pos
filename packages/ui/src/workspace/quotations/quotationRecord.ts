import { quotationDocumentDraftSchema, type PartyProfile, type Quotation, type QuotationContact, type QuotationDocumentDraft, type QuotationDraft, type QuotationSummary } from '@pos/contracts';
import { formatScaledInteger } from '@pos/domain';
import type { InventoryItem } from '../inventory/InventoryIntegration.ts';
import type { InvoiceItemSelection } from '../sales/InvoiceItemPicker.tsx';
import { quoteTotals, type QuotationRecord, type QuotationVersion } from './quotationViewModel.ts';

const actions = { created: 'created', updated: 'updated', cancelled: 'deleted', converted: 'converted' } as const;
const snapshot = (quote: Pick<Quotation, 'number'>, draft: QuotationDocumentDraft) => {
  const full: QuotationDraft = { ...draft, number: quote.number };
  return { draft: full, totals: quoteTotals(full) };
};

/** A saved quotation (or a list summary, which has no history) in the shared screens' record shape. */
export function quotationRecord(quote: QuotationSummary & { versions?: Quotation['versions'] }): QuotationRecord {
  const history = quote.versions ?? [{ version: quote.version, action: quote.status === 'cancelled' ? 'cancelled' as const
    : quote.status === 'converted' ? 'converted' as const : quote.version === 1 ? 'created' as const : 'updated' as const,
  actorId: '', actorName: '', at: quote.updatedAt, draft: quote.draft }];
  const versions: QuotationVersion[] = history.map(entry => ({
    id: String(entry.version), version: entry.version + '.0', at: entry.at, actorName: entry.actorName,
    action: actions[entry.action], snapshot: snapshot(quote, entry.draft),
  }));
  return { id: quote.id, versions, deleted: quote.status === 'cancelled',
    invoice: quote.invoiceId ? { id: quote.invoiceId, snapshot: versions.at(-1)!.snapshot } : null };
}

/** The editor's draft as saved content: the number is the record's and never part of an edit. */
export function quotationDocumentDraft(draft: QuotationDraft): QuotationDocumentDraft {
  const { number: _number, ...content } = draft;
  const parsed = quotationDocumentDraftSchema.safeParse(content);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Check the quotation details.');
  return parsed.data;
}

/** A saved party as the quotation editor's Bill To contact. */
export function quotationContact(party: PartyProfile): QuotationContact {
  const shipping = party.shipping.addresses.find(row => row.id === party.shipping.defaultAddressId);
  return { id: party.id, name: party.name, phone: party.phone ?? '', address: party.address ?? '',
    shippingAddress: shipping?.address ?? '', creditDays: party.creditPeriodDays };
}

/**
 * Sales invoice lines for converting a quotation: each item at the quoted quantity, rate,
 * tax and line discount (percentages become the amount the quotation calculated).
 * The supply type carries over. Bill-level charges, discount and round-off are not; the editor shows the
 * quoted total for comparison.
 */
export function quotationInvoicePrefill(quote: Quotation, items: readonly InventoryItem[]) {
  const totals = quoteTotals({ ...quote.draft, number: quote.number });
  const lines: InvoiceItemSelection[] = [];
  const overrides: Record<string, { rate: string; discount: string; gst: string; cess: number; inclusive: boolean }> = {};
  quote.draft.lines.forEach((line, index) => {
    const item = items.find(row => row.id === line.itemId);
    if (!item) throw new Error('A quoted item is no longer in inventory: ' + line.name + '. Restore it before converting.');
    if (overrides[item.id]) throw new Error(line.name + ' is on more than one quotation line. Add it to the invoice yourself.');
    lines.push({ item, quantity: line.qtyMilli, quantities: {} });
    overrides[item.id] = { rate: formatScaledInteger(line.ratePaise, 2), discount: formatScaledInteger(totals.lines[index]!.discountPaise, 2),
      gst: formatScaledInteger(line.gstRateBp, 2), cess: line.cessRateBp, inclusive: line.rateIsInclusive };
  });
  return { number: quote.number, totalPaise: totals.totalPaise, supplyType: quote.draft.supplyType, lines, overrides };
}
export type QuotationInvoicePrefill = ReturnType<typeof quotationInvoicePrefill>;
