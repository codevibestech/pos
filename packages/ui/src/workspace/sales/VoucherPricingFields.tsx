import { Plus } from 'lucide-react';
import { formatINR } from '@pos/domain';
import { Button } from '../../components/Button.tsx';
import { FormInput, FormSelect } from '../../components/FormControls.tsx';
import { OutlinedField } from '../../components/OutlinedField.tsx';
import { workspaceField } from '../workspaceControls.ts';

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

type AmountRow = readonly [label: string, paise: number];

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
