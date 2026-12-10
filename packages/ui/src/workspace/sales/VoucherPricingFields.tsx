import type { ComponentProps, ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ITEM_GST_RATE_PRESETS_BP } from '@pos/contracts';
import { BP, formatINR, formatScaledInteger, mulDiv, parseExactScaledDecimal } from '@pos/domain';
import { uuidv7 } from 'uuidv7';
import { Button, IconButton } from '../../components/Button.tsx';
import { FormInput, FormSelect } from '../../components/FormControls.tsx';
import { OutlinedField } from '../../components/OutlinedField.tsx';
import { workspaceField } from '../workspaceControls.ts';
import type { DiscountField, QuotationInput } from '../quotations/quotationViewModel.ts';
import '../quotations/quotations.css';

type VoucherCharge = QuotationInput['charges'][number];
/** Bill-level pricing inputs every voucher editor shares. `roundAdjustment` is signed: "-0.40" subtracts. */
export type VoucherPricing = Pick<QuotationInput, 'charges' | 'discount' | 'roundOff' | 'roundAdjustment'>;

export function QuoteField({ label, error, className, ...props }: ComponentProps<typeof FormInput> & {
  label: string; error?: string | undefined;
}) {
  return <OutlinedField label={label} error={error}><FormInput className={'quote-field ' + (className ?? '')} {...props} /></OutlinedField>;
}

export function QuoteSelect({ label, error, children, ...props }: ComponentProps<typeof FormSelect> & { label: string; error?: string | undefined }) {
  return <OutlinedField label={label} error={error}><FormSelect className="quote-field" {...props}>{children}</FormSelect></OutlinedField>;
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <IconButton type="button" variant="neutral" aria-label={label} title={label} onClick={onClick}><Trash2 size={14} /></IconButton>;
}

export function QuoteDiscount({ label, value, error, base, calculated, onChange, disabled }: {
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

export function gstOptions() {
  return ITEM_GST_RATE_PRESETS_BP.map(rate => {
    const value = formatScaledInteger(rate, 2);
    return <option key={rate} value={value}>{rate ? value + '% GST' : 'No Tax Applicable'}</option>;
  });
}

export function AddVoucherChargeButton({ count, limit, onAdd }: { count: number; limit?: number; onAdd: () => void }) {
  return <Button type="button" variant="neutral" className="justify-self-start" disabled={limit !== undefined && count >= limit} onClick={onAdd}>
    <Plus size={14} />{count ? 'Add Another Charge' : 'Add Additional Charges'}
  </Button>;
}

export function VoucherRoundOffFields({ automatic, negative, amount, amountLabel = 'Round Off Amount (₹)', amountError,
  onAutomaticChange, onNegativeChange, onAmountChange }: {
  automatic: boolean; negative: boolean; amount: string; amountLabel?: string; amountError?: string | undefined;
  onAutomaticChange: (value: boolean) => void; onNegativeChange: (value: boolean) => void; onAmountChange: (value: string) => void;
}) {
  const field = workspaceField + ' w-full';
  return <div className="grid gap-2">
    <label className="flex min-h-8 w-fit items-center gap-2">
      <FormInput type="checkbox" checked={automatic} onChange={event => onAutomaticChange(event.target.checked)} />Auto Round Off
    </label>
    {!automatic && <div className="grid grid-cols-1 items-start gap-x-3 gap-y-2 min-[421px]:grid-cols-2">
      <OutlinedField label="Round Off Direction">
        <FormSelect className={field} value={negative ? 'subtract' : 'add'} onChange={event => onNegativeChange(event.target.value === 'subtract')}>
          <option value="add">+ Add</option><option value="subtract">− Subtract</option>
        </FormSelect>
      </OutlinedField>
      <OutlinedField label={amountLabel} error={amountError}>
        <FormInput className={field} inputMode="decimal" value={amount} onChange={event => onAmountChange(event.target.value)} />
      </OutlinedField>
    </div>}
  </div>;
}

/** Green text action used for footer links such as "Add Notes" and "+ Add Discount". */
export const voucherLinkButton = 'inline-flex cursor-pointer items-center gap-2 text-left font-semibold text-primary-deep disabled:cursor-not-allowed disabled:opacity-45';

/** The footer every voucher editor renders: document options on the left, pricing and totals sections on the right. */
export function VoucherFooter({ options, disabled, children }: { options: ReactNode; disabled?: boolean | undefined; children: ReactNode }) {
  return <fieldset disabled={disabled} className="voucher-footer grid min-w-0 border-t border-border text-sm md:grid-cols-[3fr_2fr]">
    <div className="min-w-0 border-b border-border md:border-b-0 md:border-r">{options}</div>
    <div className="min-w-0 divide-y divide-border">{children}</div>
  </fieldset>;
}

export function VoucherFooterSection({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={'grid min-w-0 gap-3 p-3 ' + className}>{children}</div>;
}

/** A label/amount line. `strong` bolds the label; `balance` is the green closing line. */
export function VoucherAmountRow({ label, paise, tone }: { label: ReactNode; paise: number | null | undefined; tone?: 'strong' | 'balance' }) {
  return <div className={'flex items-baseline justify-between gap-2' + (tone === 'balance' ? ' font-semibold text-primary-deep' : '')}>
    {tone === 'strong' ? <strong>{label}</strong> : <span>{label}</span>}<span>{paise == null ? '—' : formatINR(paise)}</span>
  </div>;
}

/** "Total Amount" with a read-only value, or the caller's own input as `children`. */
export function VoucherTotalRow({ paise, label = 'Total Amount', children }: { paise?: number | undefined; label?: string; children?: ReactNode }) {
  return <div className="grid grid-cols-2 items-center gap-3">
    <strong className="text-lg">{label}</strong>
    {children ?? <FormInput className={workspaceField + ' w-full'} aria-label={label} readOnly placeholder="—" value={paise === undefined ? '' : formatINR(paise)} />}
  </div>;
}

/**
 * Two footer sections: charges, taxable amount and bill discount; then round off, `summary` lines and the total.
 * Callers own the state and pass patches back through `change`.
 */
export function VoucherPricingEditor({ value, change, errors = {}, disabled, discountLabel, discountPaise, discountBase,
  chargeLimit = 10, roundOffLabel = 'Round Off Amount (₹)', taxablePaise, summary = [], totalPaise, total }: {
  value: VoucherPricing; change: (patch: Partial<VoucherPricing>) => void; errors?: Record<string, string>;
  disabled?: boolean | undefined; discountLabel: string; discountPaise?: number | undefined; discountBase?: number | undefined;
  chargeLimit?: number; roundOffLabel?: string;
  taxablePaise?: number | undefined; summary?: readonly AmountRow[]; totalPaise?: number | undefined; total?: ReactNode;
}) {
  const subtract = value.roundAdjustment.startsWith('-');
  const changeCharge = (id: string, patch: Partial<VoucherCharge>) =>
    change({ charges: value.charges.map(charge => charge.id === id ? { ...charge, ...patch } : charge) });
  return <><VoucherFooterSection><fieldset disabled={disabled} className="grid min-w-0 gap-3">
    {value.charges.map((charge, index) => <div className="quote-charge" key={charge.id}>
      <QuoteField label={'Charge name ' + (index + 1)} maxLength={80} value={charge.name} error={errors['charges.' + index + '.name']}
        onChange={event => changeCharge(charge.id, { name: event.target.value })} />
      <QuoteField label={'Charge amount (₹) ' + (index + 1)} inputMode="decimal" value={charge.amount} error={errors['charges.' + index + '.amount']}
        onChange={event => changeCharge(charge.id, { amount: event.target.value })} />
      <QuoteSelect label={'Charge GST ' + (index + 1)} value={charge.tax} error={errors['charges.' + index + '.tax']}
        onChange={event => changeCharge(charge.id, { tax: event.target.value })}>
        {gstOptions()}
        {!ITEM_GST_RATE_PRESETS_BP.some(rate => formatScaledInteger(rate, 2) === charge.tax) && <option value={charge.tax}>{charge.tax}% GST</option>}
      </QuoteSelect>
      <RemoveButton label={'Remove charge ' + (index + 1)} onClick={() => change({ charges: value.charges.filter(row => row.id !== charge.id) })} />
    </div>)}
    <AddVoucherChargeButton count={value.charges.length} limit={chargeLimit} onAdd={() => change({
      charges: [...value.charges, { id: uuidv7(), name: '', amount: '', tax: formatScaledInteger(0, 2) }],
    })} />
    <VoucherAmountRow label="Taxable Amount" paise={taxablePaise} tone="strong" />
    {value.discount ? <div className="quote-invoice-discount">
      <QuoteSelect label="Discount timing" value={value.discount.timing} onChange={event => change({
        discount: { ...value.discount!, timing: event.target.value === 'before-tax' ? 'before-tax' : 'after-tax' },
      })}><option value="after-tax">After Tax</option><option value="before-tax">Before Tax</option></QuoteSelect>
      <QuoteDiscount label={discountLabel} value={value.discount} error={errors['discount.amount']} calculated={discountPaise} base={discountBase}
        onChange={discount => change({ discount: { ...discount, timing: value.discount!.timing } })} />
      <RemoveButton label={'Remove ' + discountLabel.toLowerCase()} onClick={() => change({ discount: null })} />
    </div> : <Button type="button" className={voucherLinkButton + ' justify-self-start'} onClick={() => change({
      discount: { timing: 'after-tax', type: 'amount', amount: '' },
    })}>+ Add Discount</Button>}
  </fieldset></VoucherFooterSection>
  <VoucherFooterSection>
    <fieldset disabled={disabled} className="min-w-0">
      <VoucherRoundOffFields automatic={value.roundOff} negative={subtract} amount={value.roundAdjustment.replace(/^-/, '')}
        amountLabel={roundOffLabel} amountError={errors.roundAdjustment} onAutomaticChange={roundOff => change({ roundOff })}
        onNegativeChange={negative => change({ roundAdjustment: (negative ? '-' : '') + (value.roundAdjustment.replace(/^-/, '') || '0') })}
        onAmountChange={amount => change({ roundAdjustment: (subtract ? '-' : '') + amount.replace(/^[+-]/, '') })} />
    </fieldset>
    {summary.filter(([, paise]) => paise !== 0).map(([label, paise]) => <VoucherAmountRow key={label} label={label} paise={paise} />)}
    <VoucherTotalRow paise={totalPaise}>{total}</VoucherTotalRow>
  </VoucherFooterSection></>;
}

export type AmountRow = readonly [label: string, paise: number];

export function VoucherAmountSummary({ rows, totalPaise, balancePaise }: {
  rows: readonly AmountRow[]; totalPaise: number | undefined; balancePaise?: number | null;
}) {
  const rowStyle = 'flex items-baseline justify-between gap-2';
  const money = (paise: number | null | undefined) => paise == null ? '—' : formatINR(paise);
  return <dl className="voucher-amount-summary grid gap-1">
    {rows.map(([label, paise]) => <div key={label} className={rowStyle}><dt>{label}</dt><dd>{money(paise)}</dd></div>)}
    <div className={rowStyle + ' border-t border-border pt-1.5 text-[15px] font-semibold'}>
      <dt>Total Amount</dt><dd>{money(totalPaise)}</dd>
    </div>
    {balancePaise !== undefined && <div className={rowStyle + ' border-t border-border pt-2 font-semibold text-primary-deep'}>
      <dt>Balance Amount</dt><dd>{money(balancePaise)}</dd>
    </div>}
  </dl>;
}
