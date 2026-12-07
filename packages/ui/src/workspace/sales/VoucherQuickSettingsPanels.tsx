import { useId, type ReactNode } from 'react';
import { INDUSTRY_TYPES, type VoucherQuickSettingsDraft } from '@pos/contracts';
import { formatQuotationNumber } from '@pos/domain';
import { FileText, PanelsTopLeft, Users } from 'lucide-react';
import { FormInput, FormSelect } from '../../components/FormControls.tsx';
import { OutlinedField } from '../../components/OutlinedField.tsx';
import { Switch } from '../../components/Switch.tsx';
import { WorkspaceTabGroup, WorkspaceTabPanel } from '../../components/WorkspaceTabs.tsx';
import { workspaceField } from '../workspaceControls.ts';
import './voucher-quick-settings.css';

const sections = [
  { id: 'invoice', label: 'Invoice Details', icon: <FileText size={17} /> },
  { id: 'party', label: 'Party Details', icon: <Users size={17} /> },
  { id: 'items', label: 'Item Table Details', icon: <PanelsTopLeft size={17} /> },
] as const;

export type VoucherQuickSettingsSection = (typeof sections)[number]['id'];

export function VoucherQuickSettingsPanels({ section, onChange, children }: {
  section: VoucherQuickSettingsSection; onChange: (value: VoucherQuickSettingsSection) => void; children: ReactNode;
}) {
  const id = useId();
  return <div className="voucher-quick-settings-layout">
    <WorkspaceTabGroup id={id} label="Quick Settings sections" options={sections} orientation="vertical"
      className="voucher-quick-settings-tabs" value={section} onChange={onChange} />
    <WorkspaceTabPanel groupId={id} tab={section} className="voucher-quick-settings-panel">{children}</WorkspaceTabPanel>
  </div>;
}

export function VoucherNumberingCard({ label, description, enabled, onToggle, children }: {
  label: string; description: string; enabled: boolean; onToggle: (value: boolean) => void; children: ReactNode;
}) {
  return <section className="voucher-settings-card">
    <label className="flex items-center justify-between gap-3">
      <span><strong className="block">{label}</strong><small className="text-ink-muted">{description}</small></span>
      <Switch aria-label={label} checked={enabled} onChange={event => onToggle(event.target.checked)} />
    </label>
    {enabled && <div className="mt-1 grid gap-2 sm:grid-cols-2">{children}</div>}
  </section>;
}

export function VoucherNumberingFields({ name, description, value, fallback, errors, onChange, preview = true }: {
  name: string; description: string; value: VoucherQuickSettingsDraft['numbering'];
  fallback: NonNullable<VoucherQuickSettingsDraft['numbering']>; errors: Record<string, string>;
  onChange: (value: VoucherQuickSettingsDraft['numbering']) => void; preview?: boolean;
}) {
  return <VoucherNumberingCard label={name + ' Prefix & Sequence Number'} description={description} enabled={value !== null}
    onToggle={enabled => onChange(enabled ? fallback : null)}>
    {value && <>
      <OutlinedField label={name + ' Prefix'} error={errors['numbering.prefix']}>
        <FormInput className={workspaceField + ' w-full'} value={value.prefix} maxLength={50}
          onChange={event => onChange({ ...value, prefix: event.target.value })} />
      </OutlinedField>
      <OutlinedField label="Sequence Number" error={errors['numbering.sequence']}>
        <FormInput className={workspaceField + ' w-full'} inputMode="numeric" value={value.sequence} maxLength={12}
          onChange={event => onChange({ ...value, sequence: event.target.value })} />
      </OutlinedField>
      {preview && /^\d{1,12}$/.test(value.sequence) && Number(value.sequence) > 0 &&
        <p className="text-xs text-ink-muted sm:col-span-2">{name} Number: {formatQuotationNumber(value.prefix, Number(value.sequence), value.sequence.length)}</p>}
    </>}
  </VoucherNumberingCard>;
}

const suggestions = ['Challan No.', 'Dispatched Through', 'Email ID', 'Financed By', 'Salesman', 'Warranty Period', 'Transport Name', 'PO Number', 'E-way Bill Number', 'Vehicle Number'];

export function VoucherSuggestedFields({ industry, onIndustryChange, selected, onToggle, atLimit = false }: {
  industry: string; onIndustryChange: (industry: string) => void; selected: (label: string) => boolean;
  onToggle: (label: string, checked: boolean) => void; atLimit?: boolean;
}) {
  return <>
    <label className="flex flex-wrap items-center justify-between gap-2">
      Industry Type
      <FormSelect className={workspaceField} value={industry} onChange={event => onIndustryChange(event.target.value)}>
        <option value="">Select Industry</option>
        {INDUSTRY_TYPES.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </FormSelect>
    </label>
    <p className="text-xs text-ink-muted">Suggested Custom Fields</p>
    {suggestions.map(label => <label key={label} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
      <FormInput type="checkbox" className="accent-primary" checked={selected(label)} disabled={atLimit && !selected(label)}
        onChange={event => onToggle(label, event.target.checked)} />{label}
    </label>)}
  </>;
}
