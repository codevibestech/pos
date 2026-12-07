import { quotationDraftSchema, salesReturnDocumentDraftSchema, salesReturnManualAmountSchema, type QuotationDraft } from '@pos/contracts';
import { calcInvoiceWithPricing, formatScaledInteger, invoiceRateForLineTotal, parseExactScaledDecimal, QTY_SCALE } from '@pos/domain';
import type { InvoiceItemSelection } from '../sales/InvoiceItemPicker.tsx';

type Discount = QuotationDraft['lines'][number]['discount'];
export type DiscountField = { type: Discount['type']; amount: string };
export type QuotationLineInput = Omit<QuotationDraft['lines'][number], 'qtyMilli' | 'ratePaise' | 'gstRateBp' | 'discount'> & {
  quantity: string; rate: string; tax: string; discount: DiscountField; amountInput?: string | undefined;
};
type ChargeInput = Omit<QuotationDraft['charges'][number], 'amountPaise' | 'gstRateBp'> & { amount: string; tax: string };
export type QuotationInput = Omit<QuotationDraft, 'lines' | 'charges' | 'discount' | 'manualRoundOffPaise'> & {
  lines: QuotationLineInput[];
  charges: ChargeInput[];
  discount: (DiscountField & { timing: NonNullable<QuotationDraft['discount']>['timing'] }) | null;
  roundAdjustment: string;
  validFor: string | null;
};

export type QuotationSnapshot = {
  draft: QuotationDraft;
  totals: ReturnType<typeof quoteTotals>;
};
export type QuotationVersion = {
  id: string; version: string; at: string; actorName: string;
  action: 'created' | 'updated' | 'deleted' | 'converted';
  snapshot: QuotationSnapshot;
};
export type QuotationRecord = {
  id: string;
  versions: QuotationVersion[];
  invoice: { id: string; snapshot: QuotationSnapshot } | null;
  deleted: boolean;
};
export const currentQuotation = (record: QuotationRecord) => record.versions.at(-1)!.snapshot;
export const quotationDetailPath = (base: string, id: string) => base + '/manual/' + id;

const readScaled = (value: string, places: number, optional = false) =>
  optional && value.trim() === '' ? 0 : parseExactScaledDecimal(value, places) ?? NaN;
const toDiscount = ({ type, amount }: DiscountField): Discount => type === 'amount'
  ? { type, amountPaise: readScaled(amount, 2, true) }
  : { type, rateBp: readScaled(amount, 2, true) };
const discountInput = (discount: Discount): DiscountField => ({
  type: discount.type, amount: formatScaledInteger(discount.type === 'amount' ? discount.amountPaise : discount.rateBp, 2),
});

export function quoteTotals(draft: QuotationDraft, manualAmountPaise?: number) {
  const lines = draft.lines.map(line => ({
    ...line, ...(line.discount.type === 'amount' ? { discountPaise: line.discount.amountPaise } : { discountBp: line.discount.rateBp }),
  }));
  const priceLines = manualAmountPaise === undefined ? lines : [{ qtyMilli: QTY_SCALE, ratePaise: manualAmountPaise, gstRateBp: 0 }];
  const totals = calcInvoiceWithPricing(priceLines, draft.supplyType, {
    additionalCharges: draft.charges,
    ...(draft.discount && { invoiceDiscount: { timing: draft.discount.timing, ...draft.discount.value } }),
    ...(draft.roundOff ? { roundOff: true } : draft.manualRoundOffPaise !== 0
      ? { manualRoundOffPaise: draft.manualRoundOffPaise } : {}),
  });
  return manualAmountPaise === undefined ? totals : { ...totals, lines: [] };
}

export function quotationInput(draft: QuotationDraft): QuotationInput {
  const { lines, charges, discount, manualRoundOffPaise, ...fields } = draft;
  return {
    ...fields, roundAdjustment: formatScaledInteger(manualRoundOffPaise, 2), validFor: null,
    lines: lines.map(({ qtyMilli, ratePaise, gstRateBp, discount, ...line }) => ({
      ...line, quantity: formatScaledInteger(qtyMilli, 3), rate: formatScaledInteger(ratePaise, 2),
      tax: formatScaledInteger(gstRateBp, 2), discount: discountInput(discount),
    })),
    charges: charges.map(({ amountPaise, gstRateBp, ...charge }) => ({
      ...charge, amount: formatScaledInteger(amountPaise, 2), tax: formatScaledInteger(gstRateBp, 2),
    })),
    discount: discount ? { timing: discount.timing, ...discountInput(discount.value) } : null,
  };
}

const inputNames: Record<string, string> = { qtyMilli: 'quantity', ratePaise: 'rate', gstRateBp: 'tax', manualRoundOffPaise: 'roundAdjustment', amountPaise: 'amount', rateBp: 'amount' };

export function validateQuotation(input: QuotationInput, today: string, numberTaken: (number: string) => boolean, invoice = false,
  salesReturn?: { manualAmount: string | null }) {
  const { lines, charges, discount, roundAdjustment, validFor, ...fields } = input;
  const unresolvedAmounts = new Set<number>();
  const inputLines = lines.map(({ quantity, rate, tax, discount, amountInput, ...line }, index) => {
    const savedDiscount = toDiscount(discount);
    const draft = { ...line, qtyMilli: readScaled(quantity, 3), ratePaise: readScaled(rate, 2), gstRateBp: readScaled(tax, 2), discount: savedDiscount };
    if (!amountInput?.trim()) return draft;
    const target = readScaled(amountInput, 2);
    const price = invoiceRateForLineTotal({
      ...draft, ...(savedDiscount.type === 'amount' ? { discountPaise: savedDiscount.amountPaise } : { discountBp: savedDiscount.rateBp }),
    }, fields.supplyType, target);
    if (price === null) unresolvedAmounts.add(index);
    return { ...draft, ratePaise: price ?? draft.ratePaise };
  });
  const amountOnly = salesReturn?.manualAmount != null && input.lines.length === 0;
  const manual = amountOnly ? salesReturnManualAmountSchema.safeParse(readScaled(salesReturn.manualAmount!, 2, true)) : undefined;
  const schema = amountOnly ? salesReturnDocumentDraftSchema : quotationDraftSchema;
  const result = schema.safeParse({
    ...fields,
    lines: inputLines,
    charges: charges.map(({ amount, tax, ...charge }) => ({
      ...charge, amountPaise: readScaled(amount, 2), gstRateBp: readScaled(tax, 2),
    })),
    discount: discount ? { timing: discount.timing, value: toDiscount(discount) } : null,
    manualRoundOffPaise: fields.roundOff ? 0 : readScaled(roundAdjustment, 2, true),
  });
  const errors: Record<string, string> = {};
  if (!result.success) for (const issue of result.error.issues) {
    const key = issue.path.filter(part => part !== 'value').map(part => inputNames[String(part)] ?? part).join('.');
    errors[key] ??= issue.code === 'invalid_type' && issue.received === 'nan' ? 'Enter a valid number in this field.' : issue.message;
  }
  const document = salesReturn ? 'sales return' : invoice ? 'invoice' : 'quotation';
  if (input.date > today) errors.date = 'The ' + document + ' date cannot be in the future.';
  const duration = validFor === null ? null : parseExactScaledDecimal(validFor, 0);
  if (validFor !== null && (duration === null || duration < 0 || duration > 9999 || !fields.expiresOn))
    errors.validFor = 'Enter a valid number of days from 0 to 9999.';
  if (invoice && errors.expiresOn && fields.expiresOn < fields.date) errors.expiresOn = 'Due date must be on or after the invoice date.';
  if (input.number.trim() && numberTaken(input.number.trim())) errors.number = 'This ' + document + ' number already exists.';
  if (invoice && !input.number.trim()) errors.number = 'Enter a sales invoice number.';
  if (salesReturn && !input.number.trim()) errors.number = 'Enter a sales return number.';
  if (manual && !manual.success) errors.manualAmount = 'Enter a positive amount with up to two decimal places, or add a return item.';
  for (const index of unresolvedAmounts) {
    errors['lines.' + index + '.amountInput'] = 'Enter an amount that matches a whole-paise unit rate for this quantity, tax and discount.';
  }
  if (!result.success || Object.keys(errors).length) return { errors };
  const manualAmountPaise = manual?.success ? manual.data : undefined;
  try { return { snapshot: { draft: result.data, totals: quoteTotals(result.data, manualAmountPaise) }, errors, manualAmountPaise }; }
  catch (failure) {
    errors.pricing = failure instanceof Error ? failure.message + '.' : 'Check the discount, charges and round off.';
    return { errors };
  }
}

export function quotationItemLine({ item, quantity }: InvoiceItemSelection): QuotationLineInput {
  return {
    itemId: item.id, name: item.name, description: item.description ?? '', hsn: item.hsn ?? '', unit: item.unit,
    quantity: formatScaledInteger(quantity, 3), rate: formatScaledInteger(item.salePricePaise, 2),
    tax: formatScaledInteger(item.gstRateBp, 2), rateIsInclusive: item.salePriceIncludesTax ?? item.priceIsInclusive === 1,
    cessRateBp: item.cessRateBp, batch: '', manufacturedOn: '', expiresOn: '',
    discount: item.salesDiscount ? item.salesDiscount.kind === 'percent'
      ? { type: 'percentage', amount: formatScaledInteger(item.salesDiscount.basisPoints, 2) }
      : { type: 'amount', amount: formatScaledInteger(item.salesDiscount.amountPaise, 2) }
      : { type: 'amount', amount: '' },
  };
}

export const quotationCalendar = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
export const quotationDateLabel = (day: string) => day ? quotationCalendar.format(new Date(day + 'T00:00:00Z')) : '—';
export const quotationDayDifference = (from: string, to: string) =>
  (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000;
