import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { uuidv7 } from 'uuidv7';
import { MAX_PARTY_CUSTOM_FIELDS, MAX_VOUCHER_CUSTOM_FIELDS, VOUCHER_TRACKING_COLUMNS, voucherQuickSettingsSchema, type VoucherQuickSettingsDraft } from '@pos/contracts';
import { Button, IconButton } from '../../components/Button.tsx';
import { FormInput, FormSelect } from '../../components/FormControls.tsx';
import { OutlinedField } from '../../components/OutlinedField.tsx';
import { PreviewDraftDialog } from '../../components/PreviewDraftDialog.tsx';
import { Switch } from '../../components/Switch.tsx';
import { workspaceField } from '../workspaceControls.ts';
import { VoucherNumberingFields, VoucherQuickSettingsPanels, VoucherSuggestedFields, type VoucherQuickSettingsSection } from './VoucherQuickSettingsPanels.tsx';

const field = workspaceField + ' w-full';
const suggestedId = (label: string) => 'suggested-' + label;

function SettingsField({ label, value, maxLength = 64, error, visible, onToggle, onChange, onRemove }: {
  label: string; value: string; maxLength?: number; error?: string | undefined; visible?: boolean;
  onToggle?: (checked: boolean) => void; onChange: (value: string) => void; onRemove: () => void;
}) {
  return <div className="flex items-start gap-2">
    {onToggle && <FormInput type="checkbox" className="mt-3 shrink-0 accent-primary" aria-label={'Show ' + (value || label)}
      checked={visible} onChange={event => onToggle(event.target.checked)} />}
    <div className="min-w-0 flex-1"><OutlinedField label={label} error={error}>
      <FormInput className={field} value={value} maxLength={maxLength} onChange={event => onChange(event.target.value)} />
    </OutlinedField></div>
    <IconButton type="button" variant="neutral" aria-label={'Remove ' + label.toLowerCase()} onClick={onRemove}><Trash2 size={15} /></IconButton>
  </div>;
}

function AddField({ limitReached, onAdd }: { limitReached: boolean; onAdd: () => void }) {
  return <Button type="button" disabled={limitReached} onClick={onAdd}
    className="min-h-8 cursor-pointer rounded-md border border-dashed border-primary-border px-3 text-primary-deep hover:bg-primary-tint disabled:opacity-50"
    aria-label="Add New Field">+ Add New Field</Button>;
}

function ItemOption({ label, description, checked = false, onToggle }: {
  label: string; description: string; checked?: boolean; onToggle?: (checked: boolean) => void;
}) {
  return <label className="voucher-settings-card grid-cols-[minmax(0,1fr)_auto] items-center">
    <span><strong className="block">{label}</strong><small className="text-ink-muted">{description}</small></span>
    <Switch aria-label={label} checked={checked} disabled={!onToggle} onChange={event => onToggle?.(event.target.checked)} />
  </label>;
}

export function VoucherQuickSettings({ documentName, initial, initialSection = 'invoice', showPurchasePrice = false, onClose, onSave }: {
  documentName: 'Invoice' | 'Purchase Invoice' | 'Quotation' | 'Sales Return'; initial: VoucherQuickSettingsDraft; initialSection?: VoucherQuickSettingsSection;
  showPurchasePrice?: boolean; onClose: () => void; onSave?: (draft: VoucherQuickSettingsDraft) => boolean | Promise<boolean>;
}) {
  const [section, setSection] = useState<VoucherQuickSettingsSection>(initialSection);
  const [purchasePrice, setPurchasePrice] = useState(showPurchasePrice);
  const invoice = documentName === 'Invoice' || documentName === 'Purchase Invoice';
  const forDocument = initial.number !== undefined;
  const invoicePreview = invoice && !forDocument;
  const settingsSection = (invalid: string | undefined) => setSection(invalid?.startsWith('partyFields') ? 'party' : invalid?.startsWith('itemCustomFields') ? 'items' : 'invoice');
  return <PreviewDraftDialog title="Quick Settings" className="pos-modal voucher-quick-settings" initial={initial} schema={voucherQuickSettingsSchema}
    onClose={onClose} {...(onSave && { onSave })} onInvalid={settingsSection} disablePristineSave
    saveLabel={forDocument ? 'Apply to ' + documentName : 'Save'} footerHint={invoicePreview && <span className="mr-auto self-center text-xs text-ink-muted">
      Settings preview · <Link to="/app/settings/invoice" onClick={onClose} className="font-semibold text-primary-deep">Full Invoice Settings</Link>
    </span>}>
    {(value, set, errors) => <VoucherQuickSettingsPanels section={section} onChange={setSection}>
      {section === 'invoice' && <>
        {forDocument ? <section className="voucher-settings-card sm:grid-cols-2">
          <OutlinedField label={documentName + ' Number'} error={errors.number}>
            <FormInput className={field} maxLength={64} value={value.number} onChange={event => set('number', event.target.value)} />
          </OutlinedField>
          <OutlinedField label="GST Supply Type">
            <FormSelect className={field} value={value.supplyType} onChange={event => set('supplyType', event.target.value === 'inter' ? 'inter' : 'intra')}>
              <option value="intra">Within state (CGST + SGST)</option><option value="inter">Across states (IGST)</option>
            </FormSelect>
          </OutlinedField>
        </section> : <VoucherNumberingFields name={documentName} value={value.numbering} errors={errors} preview={!invoice}
          description={invoice ? 'Invoice numbers are assigned to registered devices.' : 'Set the prefix and starting sequence for new documents.'}
          fallback={initial.numbering ?? { prefix: documentName === 'Quotation' ? 'Q-' : '', sequence: '1' }}
          onChange={numbering => set('numbering', numbering)} />}
        <section className="voucher-settings-card">
          <h3 className="text-sm font-semibold">Show or Hide Invoice Custom Fields</h3>
          <VoucherSuggestedFields industry={value.industry} onIndustryChange={industry => set('industry', industry)}
            atLimit={value.customFields.length >= MAX_VOUCHER_CUSTOM_FIELDS}
            selected={label => value.customFields.some(row => row.id === suggestedId(label))}
            onToggle={(label, checked) => {
              const id = suggestedId(label);
              set('customFields', checked ? [...value.customFields, { id, label, value: '' }] : value.customFields.filter(row => row.id !== id));
            }} />
          <h3 className="text-xs text-ink-muted">Your Custom Fields</h3>
          {value.customFields.map((custom, index) => <SettingsField key={custom.id} label={'Custom Field Name ' + (index + 1)} value={custom.label}
            error={errors['customFields.' + index + '.label']}
            onChange={label => set('customFields', value.customFields.map(row => row.id === custom.id ? { ...row, label } : row))}
            onRemove={() => set('customFields', value.customFields.filter(row => row.id !== custom.id))} />)}
          <AddField limitReached={value.customFields.length >= MAX_VOUCHER_CUSTOM_FIELDS}
            onAdd={() => set('customFields', [...value.customFields, { id: uuidv7(), label: '', value: '' }])} />
        </section>
      </>}
      {section === 'party' && <section className="voucher-settings-card">
        <h3 className="text-sm font-semibold">Add party custom fields</h3>
        <p className="text-xs text-ink-muted">Your Custom Fields</p>
        {value.partyFields.map((custom, index) => <SettingsField key={custom.id} label={'Party Custom Field Name ' + (index + 1)} value={custom.name} maxLength={200}
          error={errors['partyFields.' + index + '.name']}
          onChange={name => set('partyFields', value.partyFields.map(row => row.id === custom.id ? { ...row, name } : row))}
          onRemove={() => set('partyFields', value.partyFields.filter(row => row.id !== custom.id))} />)}
        <AddField limitReached={value.partyFields.length >= MAX_PARTY_CUSTOM_FIELDS}
          onAdd={() => set('partyFields', [...value.partyFields, { id: uuidv7(), name: '' }])} />
        {value.showPartyPhone !== undefined && <label className="flex items-center gap-2">
          <FormInput type="checkbox" checked={value.showPartyPhone} onChange={event => set('showPartyPhone', event.target.checked)} />Show Party Phone on {documentName}
        </label>}
      </section>}
      {section === 'items' && <>
        {invoicePreview && <ItemOption label="Show Purchase Price while adding Items" description="Purchase price visibility in the item picker follows your access."
          checked={purchasePrice} onToggle={setPurchasePrice} />}
        <ItemOption label="Show Item Image on Invoice" description="Item image rendering is unavailable in Quick Settings." />
        <ItemOption label="Price History" description="Party-specific price history is unavailable." />
        {invoicePreview && documentName !== 'Purchase Invoice' && <ItemOption label="Restrict sales of out-of-stock items" description="Sales invoices validate available stock when previewing and saving." checked />}
        <section className="voucher-settings-card">
          <h3 className="text-sm font-semibold">Show or Hide Item Table Columns</h3>
          <p className="text-xs text-ink-muted">Fixed Columns</p>
          {['Quantity', 'Price/Item (₹)'].map(label => <label key={label} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
            <FormInput type="checkbox" className="accent-primary" checked disabled />{label}
          </label>)}
          <p className="text-xs text-ink-muted">Your Custom Fields</p>
          {value.itemCustomFields.map((custom, index) => <SettingsField key={custom.id} label={'Item Custom Field Name ' + (index + 1)} value={custom.label}
            error={errors['itemCustomFields.' + index + '.label']} visible={custom.visible}
            onToggle={visible => set('itemCustomFields', value.itemCustomFields.map(row => row.id === custom.id ? { ...row, visible } : row))}
            onChange={label => set('itemCustomFields', value.itemCustomFields.map(row => row.id === custom.id ? { ...row, label } : row))}
            onRemove={() => set('itemCustomFields', value.itemCustomFields.filter(row => row.id !== custom.id))} />)}
          {VOUCHER_TRACKING_COLUMNS.map(([key, label]) => <label key={key} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
            <FormInput type="checkbox" className="accent-primary" checked={value.trackingColumns[key]}
              onChange={event => set('trackingColumns', { ...value.trackingColumns, [key]: event.target.checked })} />{label}
          </label>)}
          <AddField limitReached={value.itemCustomFields.length >= MAX_VOUCHER_CUSTOM_FIELDS}
            onAdd={() => set('itemCustomFields', [...value.itemCustomFields, { id: uuidv7(), label: '', visible: true }])} />
        </section>
      </>}
    </VoucherQuickSettingsPanels>}
  </PreviewDraftDialog>;
}
