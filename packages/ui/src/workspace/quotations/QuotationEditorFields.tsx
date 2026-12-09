import type { ComponentProps, ReactNode } from 'react';
import { CalendarPlus, Plus, Search, Trash2 } from 'lucide-react';
import { calendarDaySchema, defaultVoucherQuickPreferences, ITEM_GST_RATE_PRESETS_BP, VOUCHER_TRACKING_COLUMNS } from '@pos/contracts';
import { BP, formatINR, formatQty, formatScaledInteger, invoiceDueDate, mulDiv, parseExactScaledDecimal, sumPaise } from '@pos/domain';
import { Button, IconButton } from '../../components/Button.tsx';
import { FormInput, FormSelect, FormTextarea } from '../../components/FormControls.tsx';
import { OutlinedField } from '../../components/OutlinedField.tsx';
import { TableHeaderRow, WorkspaceTable } from '../../components/WorkspaceTable.tsx';
import { VoucherEditorSection, VoucherItemActions } from '../sales/VoucherEditorLayout.tsx';
import { QuotationTotals } from './QuotationDocument.tsx';
import { AddVoucherChargeButton, VoucherRoundOffFields } from '../sales/VoucherPricingFields.tsx';
import { QuotationDocumentOptions, type QuotationBankActions } from './QuotationDocumentOptions.tsx';
import { quotationDayDifference, type DiscountField, type QuotationInput, type QuotationLineInput, type QuotationSnapshot } from './quotationViewModel.ts';

export function QuoteField({ label, error, className, ...props }: ComponentProps<typeof FormInput> & {
  label: string; error?: string | undefined;
}) {
  return <OutlinedField label={label} error={error}><FormInput className={'quote-field ' + (className ?? '')} {...props} /></OutlinedField>;
}

function QuoteSelect({ label, error, children, ...props }: ComponentProps<typeof FormSelect> & { label: string; error?: string | undefined }) {
  return <OutlinedField label={label} error={error}><FormSelect className="quote-field" {...props}>{children}</FormSelect></OutlinedField>;
}

function QuoteText({ label, error, ...props }: ComponentProps<typeof FormTextarea> & { label: string; error?: string | undefined }) {
  return <OutlinedField label={label} error={error}><FormTextarea className="quote-field" {...props} /></OutlinedField>;
}

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return <IconButton type="button" variant="neutral" aria-label={label} title={label} onClick={onClick}><Trash2 size={14} /></IconButton>;
}

export function QuotationDates({ draft, today, errors, change, invoice = false, salesReturn, actions, numberLocked }: {
  draft: QuotationInput; today: string; errors: Record<string, string>; change: (patch: Partial<QuotationInput>) => void;
  invoice?: boolean;
  salesReturn?: ReactNode;
  actions?: ReactNode;
  numberLocked?: boolean | undefined;
}) {
  const dateValid = calendarDaySchema.safeParse(draft.date).success;
  const days = draft.validFor ?? (dateValid && calendarDaySchema.safeParse(draft.expiresOn).success ? String(quotationDayDifference(draft.date, draft.expiresOn)) : '');
  const duration = (date: string, value: string) => {
    const count = parseExactScaledDecimal(value, 0);
    if (count === null || count < 0 || count > 9999 || !calendarDaySchema.safeParse(date).success) return '';
    try { return invoiceDueDate(date, count); } catch { return ''; }
  };
  const label = salesReturn ? 'Sales Return' : invoice ? 'Sales Invoice' : 'Quotation';
  return <VoucherEditorSection heading="Invoice Details" actions={actions}>
    <div className="grid gap-3 p-3">
      <div className="quote-form-grid">
        <QuoteField label={label + ' No.'} value={draft.number} required maxLength={64} error={errors.number} readOnly={numberLocked}
          title={numberLocked ? 'Numbers come from this device\'s quotation series and never change.' : undefined} onChange={event => change({ number: event.target.value })} />
        <QuoteField label={label + ' Date'} value={draft.date} required type="date" max={today} error={errors.date} onChange={event => {
          const date = event.target.value;
          change({ date, expiresOn: duration(date, days) || draft.expiresOn });
        }} />
      </div>
      {draft.customFields?.map(({ id, label, value }, index) => <QuoteField key={id} label={label} value={value} maxLength={240}
        error={errors['customFields.' + index + '.value']} onChange={event => change({
          customFields: draft.customFields?.map(field => field.id === id ? { ...field, value: event.target.value } : field),
        })} />)}
      {salesReturn ?? (draft.expiresOn || draft.validFor !== null || errors.expiresOn ? <div className="quote-form-grid quote-validity">
        <QuoteField label={invoice ? 'Payment Terms (Days)' : 'Valid For (Days)'} inputMode="numeric" maxLength={4} value={days} error={errors.validFor}
          onChange={event => change({ validFor: event.target.value, expiresOn: duration(draft.date, event.target.value) })} />
        <QuoteField label={invoice ? 'Due Date' : 'Validity Date'} type="date" min={draft.date} value={draft.expiresOn} error={errors.expiresOn}
          onChange={event => change({ expiresOn: event.target.value, validFor: null })} />
        <Remove label={invoice ? 'Remove due date' : 'Remove validity date'} onClick={() => change({ expiresOn: '', validFor: null })} />
      </div> : <Button type="button" variant="neutral" disabled={!dateValid || !duration(draft.date, '30')} onClick={() => change({ expiresOn: duration(draft.date, '30') })}><CalendarPlus size={15} />Add Due Date</Button>)}
    </div>
  </VoucherEditorSection>;
}

function QuoteDiscount({ label, value, error, base, calculated, onChange, disabled }: {
  label: string; value: DiscountField; error?: string | undefined; base?: number | undefined; calculated?: number | undefined;
  onChange: (discount: DiscountField) => void;
  disabled?: boolean | undefined;
}) {
  const amount = value.type === 'amount' ? value.amount : calculated !== undefined ? formatScaledInteger(calculated, 2) : '';
  const enteredAmount = value.type === 'amount' ? parseExactScaledDecimal(value.amount || '0', 2) : null;
  const rate = value.type === 'percentage' ? value.amount : base && enteredAmount !== null && enteredAmount >= 0 && enteredAmount <= base
    ? formatScaledInteger(mulDiv(enteredAmount, BP, base), 2) : '';
  return <div className="quote-discount">
    <QuoteField label={label + ' (₹)'} inputMode="decimal" value={amount} disabled={disabled} error={value.type === 'amount' ? error : undefined}
      onChange={event => onChange({ type: 'amount', amount: event.target.value })} />
    <QuoteField label={label + ' (%)'} inputMode="decimal" value={rate} disabled={disabled} error={value.type === 'percentage' ? error : undefined}
      onChange={event => onChange({ type: 'percentage', amount: event.target.value })} />
  </div>;
}

function gstOptions() {
  return ITEM_GST_RATE_PRESETS_BP.map(rate => {
    const value = formatScaledInteger(rate, 2);
    return <option key={rate} value={value}>{rate ? value + '% GST' : 'No Tax Applicable'}</option>;
  });
}

export function QuotationLines({ draft, snapshot, errors, changeLine, remove, add, scan, onHsn, invoice = false, salesReturn = false, linked = false, actions }: {
  draft: QuotationInput; snapshot: QuotationSnapshot | undefined; errors: Record<string, string>;
  changeLine: (index: number, patch: Partial<QuotationLineInput>) => void; remove: (index: number) => void;
  add: () => void; scan: () => void;
  onHsn: (index: number) => void;
  invoice?: boolean;
  salesReturn?: boolean;
  linked?: boolean;
  actions?: ReactNode;
}) {
  const document = salesReturn ? 'sales return' : invoice ? 'invoice' : 'quotation';
  const totals = snapshot?.totals;
  const tracking = VOUCHER_TRACKING_COLUMNS.filter(([key]) => (draft.trackingColumns ?? defaultVoucherQuickPreferences.trackingColumns)[key] ||
    draft.lines.some((_, index) => errors['lines.' + index + '.' + key]));
  const custom = (draft.itemCustomFields ?? []).filter(field => field.visible || draft.lines.some((_, index) => errors[`lines.${index}.customValues.${field.id}`]));
  const columns = ['No.', 'Items', 'HSN', ...tracking.map(([, label]) => label), ...custom.map(({ id, label }) => ({ id: 'custom-' + id, label })),
    'Qty', 'Price/Item (₹)', 'Discount', 'Tax', 'Amount (₹)', { id: 'actions', label: actions ?? 'Actions' }];
  let subtotalQuantity: number | undefined;
  try { subtotalQuantity = totals && sumPaise(draft.lines.map(line => parseExactScaledDecimal(line.quantity, 3) ?? 0)); }
  catch { /* Document quantities can be valid individually even if their sum exceeds the display range. */ }
  return <section className="quote-line-section" aria-label={salesReturn ? 'Sales return items' : invoice ? 'Invoice items' : 'Quotation items'}>
    <WorkspaceTable label={salesReturn ? 'Sales return line items' : invoice ? 'Invoice line items' : 'Quotation line items'} className="quote-line-region" tableClassName="quote-table quote-line-table"
      header={<TableHeaderRow columns={columns} />}
      footer={<tr><th colSpan={3 + tracking.length + custom.length} scope="row">Subtotal</th>
        <td>{subtotalQuantity === undefined ? '—' : formatQty(subtotalQuantity)}</td><td />
        <td>{totals ? formatINR(sumPaise(totals.lines.map(line => line.discountPaise))) : '—'}</td>
        <td>{totals ? formatINR(sumPaise(totals.lines.map(line => sumPaise([line.cgstPaise, line.sgstPaise, line.igstPaise, line.cessPaise])))) : '—'}</td>
        <td>{totals ? formatINR(sumPaise(totals.lines.map(line => line.totalPaise))) : '—'}</td><td />
      </tr>}>
      {draft.lines.map((line, index) => {
        const error = (name: string) => errors['lines.' + index + '.' + name];
        const field = (key: 'description' | 'hsn' | 'quantity' | 'rate' | 'tax' | 'batch' | 'manufacturedOn' | 'expiresOn', label: string, props?: ComponentProps<typeof FormInput>) =>
          <QuoteField label={label} aria-label={label + ' for ' + line.name} value={line[key]} error={error(key)} disabled={linked && key !== 'quantity'}
            onChange={event => changeLine(index, { [key]: event.target.value })} {...props} />;
        const priced = totals?.lines[index];
        return <tr key={line.itemId}>
          <td>{index + 1}</td>
          <td><strong>{line.name}</strong><QuoteText label={'Description for ' + line.name} rows={2} maxLength={500} value={line.description} disabled={linked}
            error={error('description')} onChange={event => changeLine(index, { description: event.target.value })} />
          </td>
          <td><div className="quote-hsn">
            {field('hsn', 'HSN/SAC', { inputMode: 'numeric', maxLength: 8 })}
            <IconButton type="button" aria-label={'Find HSN for ' + line.name} disabled={linked} title="Find HSN code" onClick={() => onHsn(index)}><Search size={14} /></IconButton>
          </div></td>
          {tracking.map(([key, label]) => <td key={key}>{field(key, label, key === 'batch' ? { maxLength: 80 } : { type: 'date' })}</td>)}
          {custom.map(({ id, label }) => <td key={id} className="min-w-28">
            <QuoteField label={label} aria-label={label + ' for ' + line.name} maxLength={240} disabled={linked}
              value={line.customValues?.[id] ?? ''} error={error('customValues.' + id)}
              onChange={event => changeLine(index, { customValues: { ...line.customValues, [id]: event.target.value } })} />
          </td>)}
          <td>{field('quantity', 'Quantity', { inputMode: 'decimal' })}<small>{line.unit}</small></td>
          <td><QuoteField label="Rate (₹)" aria-label={'Rate (₹) for ' + line.name} inputMode="decimal" error={error('rate')} disabled={linked}
            value={line.amountInput && snapshot?.draft.lines[index] ? formatScaledInteger(snapshot.draft.lines[index]!.ratePaise, 2) : line.rate}
            onChange={event => changeLine(index, { rate: event.target.value, amountInput: undefined })} />
            <label className="quote-checkbox"><FormInput type="checkbox" checked={line.rateIsInclusive} disabled={linked} onChange={event => changeLine(index, { rateIsInclusive: event.target.checked })} />Tax inclusive</label>
          </td>
          <td><QuoteDiscount label={'Discount for ' + line.name} value={line.discount} error={error('discount.amount')}
            base={priced?.grossPaise} calculated={priced?.discountPaise} disabled={linked} onChange={discount => changeLine(index, { discount })} /></td>
          <td><QuoteSelect label={'Tax for ' + line.name} value={line.tax} error={error('tax')} disabled={linked} onChange={event => changeLine(index, { tax: event.target.value })}>
            {gstOptions()}
            {!ITEM_GST_RATE_PRESETS_BP.some(rate => formatScaledInteger(rate, 2) === line.tax) && <option value={line.tax}>{line.tax}% GST</option>}
          </QuoteSelect>{priced && <small>{formatINR(sumPaise([priced.cgstPaise, priced.sgstPaise, priced.igstPaise, priced.cessPaise]))}</small>}</td>
          <td><QuoteField label="Amount (₹)" aria-label={'Amount (₹) for ' + line.name} inputMode="decimal" disabled={linked}
            title="Enter a line amount to adjust the unit rate."
            value={line.amountInput ?? (priced ? formatScaledInteger(priced.totalPaise, 2) : '')} error={error('amountInput')}
            onChange={event => changeLine(index, { amountInput: event.target.value })} /></td>
          <td><Remove label={'Remove ' + line.name} onClick={() => remove(index)} /></td>
        </tr>;
      })}
      {!draft.lines.length && <tr><td colSpan={columns.length} className="quote-empty">Choose items or services for this {document}.</td></tr>}
    </WorkspaceTable>
    {!linked && <div className="quote-toolbar quote-item-actions">
      <VoucherItemActions onAdd={add} onScan={scan} invalid={Boolean(errors.lines)} />
    </div>}
    {errors.lines && <p className="quote-error" role="alert">{errors.lines}</p>}
  </section>;
}

export function QuotationFooter({ draft, totals, errors, change, accounts, invoice = false, salesReturn = false, linked = false, settlement, manualTotal }: {
  draft: QuotationInput; totals: QuotationSnapshot['totals'] | undefined; errors: Record<string, string>;
  change: (patch: Partial<QuotationInput>) => void;
  accounts?: QuotationBankActions | undefined;
  invoice?: boolean;
  salesReturn?: boolean;
  linked?: boolean;
  settlement?: ReactNode;
  manualTotal?: { value: string; onChange: (value: string) => void } | undefined;
}) {
  const subtract = draft.roundAdjustment.startsWith('-');
  const billDiscount = totals?.pricing?.invoiceDiscountPaise ?? 0;
  const discountBase = totals && (draft.discount?.timing === 'after-tax'
    ? sumPaise([totals.totalPaise, billDiscount, -totals.roundOffPaise])
    : sumPaise([...totals.lines.map(line => line.taxablePaise), billDiscount]));
  const changeCharge = (id: string, patch: Partial<QuotationInput['charges'][number]>) =>
    change({ charges: draft.charges.map(charge => charge.id === id ? { ...charge, ...patch } : charge) });
  return <div className="quote-editor-grid quote-editor-footer">
    <section className="quote-editor-card">
      <QuotationDocumentOptions notes={draft.notes} terms={draft.terms} assets={draft} accounts={accounts} change={change} />
    </section>
    <section className="quote-editor-card">
      <h2>Charges &amp; Totals</h2>
      <fieldset disabled={linked} className="grid gap-3">
      {draft.charges.map((charge, index) => <div className="quote-charge" key={charge.id}>
        <QuoteField label={'Charge name ' + (index + 1)} maxLength={80} value={charge.name} error={errors['charges.' + index + '.name']}
          onChange={event => changeCharge(charge.id, { name: event.target.value })} />
        <QuoteField label={'Charge amount (₹) ' + (index + 1)} inputMode="decimal" value={charge.amount} error={errors['charges.' + index + '.amount']}
          onChange={event => changeCharge(charge.id, { amount: event.target.value })} />
        <QuoteSelect label={'Charge GST ' + (index + 1)} value={charge.tax} error={errors['charges.' + index + '.tax']}
          onChange={event => changeCharge(charge.id, { tax: event.target.value })}>
          {gstOptions()}
        </QuoteSelect>
        <Remove label={'Remove charge ' + (index + 1)} onClick={() => change({ charges: draft.charges.filter(row => row.id !== charge.id) })} />
      </div>)}
      <div className="quote-toolbar">
        <AddVoucherChargeButton count={draft.charges.length} limit={10} onAdd={() => change({
          charges: [...draft.charges, { id: crypto.randomUUID(), name: '', amount: '', tax: '0' }],
        })} />
        {!draft.discount && <Button type="button" variant="neutral" onClick={() => change({
          discount: { timing: 'after-tax', type: 'amount', amount: '' },
        })}><Plus size={14} />Add Discount</Button>}
      </div>
      {draft.discount && <div className="quote-invoice-discount">
        <QuoteSelect label="Discount timing" value={draft.discount.timing} onChange={event => change({
          discount: { ...draft.discount!, timing: event.target.value === 'before-tax' ? 'before-tax' : 'after-tax' },
        })}><option value="after-tax">After Tax</option><option value="before-tax">Before Tax</option></QuoteSelect>
        <QuoteDiscount label={salesReturn ? 'Sales Return Discount' : invoice ? 'Invoice Discount' : 'Quotation Discount'} value={draft.discount} error={errors['discount.amount']} calculated={billDiscount} base={discountBase}
          onChange={discount => change({ discount: { ...discount, timing: draft.discount!.timing } })} />
        <Remove label={salesReturn ? 'Remove sales return discount' : invoice ? 'Remove invoice discount' : 'Remove quotation discount'}
          onClick={() => change({ discount: null })} />
      </div>}
      <VoucherRoundOffFields automatic={draft.roundOff} negative={subtract} amount={draft.roundAdjustment.replace(/^-/, '')}
        amountError={errors.roundAdjustment} onAutomaticChange={roundOff => change({ roundOff })}
        onNegativeChange={negative => change({ roundAdjustment: (negative ? '-' : '') + (draft.roundAdjustment.replace(/^-/, '') || '0') })}
        onAmountChange={amount => change({ roundAdjustment: (subtract ? '-' : '') + amount.replace(/^[+-]/, '') })} />
      </fieldset>
      {manualTotal && <QuoteField label="Total Amount (₹)" inputMode="decimal" maxLength={16} value={manualTotal.value}
        error={errors.manualAmount} placeholder="Enter return amount" onChange={event => manualTotal.onChange(event.target.value)} />}
      <QuotationTotals totals={totals} showBalance={!salesReturn} />
      {settlement}
    </section>
  </div>;
}
