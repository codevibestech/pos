import { quotationShippingSchema, type QuotationContact } from '@pos/contracts';
import { Button } from '../../components/Button.tsx';
import { FormTextarea } from '../../components/FormControls.tsx';
import { OutlinedField } from '../../components/OutlinedField.tsx';
import { PreviewDraftDialog } from '../../components/PreviewDraftDialog.tsx';

export function QuotationShippingDialog({ party, address, onSave, onClose }: {
  party: QuotationContact; address: string; onSave: (value: string) => void; onClose: () => void;
}) {
  return <PreviewDraftDialog title="Change Shipping Address" className="pos-modal quote-dialog" saveLabel="Use Shipping Address"
    initial={{ address }} schema={quotationShippingSchema} onClose={onClose} onSave={value => { onSave(value.address); return true; }}>
    {(draft, set, errors) => <>
      {party.address && <Button type="button" variant="neutral" onClick={() => set('address', party.address)}>Use Billing Address</Button>}
      {party.shippingAddress && <Button type="button" variant="neutral" onClick={() => set('address', party.shippingAddress)}>Use Party Shipping Address</Button>}
      <OutlinedField label="Shipping Address" error={errors.address}>
        <FormTextarea className="quote-field" maxLength={quotationShippingSchema.shape.address.maxLength ?? undefined} rows={4} value={draft.address} onChange={event => set('address', event.target.value)} />
      </OutlinedField>
    </>}
  </PreviewDraftDialog>;
}
