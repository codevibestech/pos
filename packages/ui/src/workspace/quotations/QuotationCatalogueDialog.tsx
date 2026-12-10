import { quotationCatalogueItemSchema, type QuotationCatalogueItem } from '@pos/contracts';
import { parseExactScaledDecimal } from '@pos/domain';
import { PreviewDraftDialog } from '../../components/PreviewDraftDialog.tsx';
import { QuoteField } from '../sales/VoucherPricingFields.tsx';

const fields = [
  ['name', 'Item Name', 160], ['sku', 'Item Code / Barcode', 100], ['unit', 'Unit', 32],
  ['hsn', 'HSN/SAC', 8], ['price', 'Sale Price (₹)', 18], ['gst', 'GST (%)', 6],
] as const;
const initial = { name: '', sku: '', unit: 'PCS', hsn: '', price: '', gst: '0' };

export function QuotationCatalogueDialog({ onClose, onSave }: { onClose: () => void; onSave: (item: QuotationCatalogueItem) => void }) {
  return <PreviewDraftDialog title="Create Demo Item" className="pos-modal quote-dialog" initial={initial} saveLabel="Save Item" onClose={onClose}
    schema={{ safeParse: value => {
      const input = value as typeof initial;
      return quotationCatalogueItemSchema.safeParse({
        ...input, price: parseExactScaledDecimal(input.price, 2) ?? NaN, gst: parseExactScaledDecimal(input.gst, 2) ?? NaN,
      });
    } }} onSave={item => { onSave(item); return true; }}>
    {(draft, set, errors) => fields.map(([key, label, maxLength]) => <QuoteField key={key} label={label} maxLength={maxLength} value={draft[key]}
      error={errors[key] && (key === 'price' || key === 'gst' ? 'Enter a valid amount or rate with up to two decimal places.' : errors[key])}
      onChange={event => set(key, event.target.value)} />)}
  </PreviewDraftDialog>;
}
