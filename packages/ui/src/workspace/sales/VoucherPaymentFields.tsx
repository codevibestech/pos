import { SALES_VOUCHER_PAYMENT_MODES, salesVoucherPaymentModeSchema, type SalesVoucherPaymentMode } from '@pos/contracts';
import { FormSelect } from '../../components/FormControls.tsx';
import { OutlinedField } from '../../components/OutlinedField.tsx';

export function VoucherPaymentMode({ label = 'Payment Mode', value, onChange, disabled }: {
  label?: string;
  value: SalesVoucherPaymentMode;
  onChange: (value: SalesVoucherPaymentMode) => void;
  disabled?: boolean | undefined;
}) {
  return <OutlinedField label={label}>
    <FormSelect className="quote-field" disabled={disabled} value={value}
      onChange={event => onChange(salesVoucherPaymentModeSchema.parse(event.target.value))}>
      {SALES_VOUCHER_PAYMENT_MODES.map(mode => <option key={mode}>{mode}</option>)}
    </FormSelect>
  </OutlinedField>;
}

