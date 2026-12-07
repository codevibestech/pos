import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, ClipboardList, Keyboard, Search, Settings } from 'lucide-react';
import { paymentInPreviewSchema, quotationContactSchema, voucherQuickSettingsSchema, type QuotationDirectoryContact,
  type SalesVoucherPaymentMode, type VoucherQuickSettingsDraft } from '@pos/contracts';
import { formatINR, formatScaledInteger, parseExactScaledDecimal, sumPaise } from '@pos/domain';
import { uuidv7 } from 'uuidv7';
import { Button, IconButton } from '../../components/Button.tsx';
import { FormInput, FormTextarea } from '../../components/FormControls.tsx';
import { FieldHint } from '../../components/FieldHint.tsx';
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx';
import { OutlinedField } from '../../components/OutlinedField.tsx';
import { PreviewDraftDialog } from '../../components/PreviewDraftDialog.tsx';
import { UnsavedDraftScope } from '../../components/UnsavedDraftScope.tsx';
import { WorkspaceBackButton } from '../../components/WorkspaceBackButton.tsx';
import { WorkspaceDirectorySearch } from '../../components/WorkspaceDirectory.tsx';
import { WorkspaceFilterSection } from '../../components/WorkspaceFilters.tsx';
import { WorkspaceForm } from '../../components/WorkspaceForm.tsx';
import { WorkspaceHeader } from '../../components/WorkspaceHeader.tsx';
import { WorkspaceTable } from '../../components/WorkspaceTable.tsx';
import { useUIAction } from '../../hooks/useUIAction.ts';
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts';
import { WorkspaceUIProvider } from '../WorkspaceUI.tsx';
import type { WorkspaceUIAdapter } from '../WorkspaceContext.ts';
import CreatePartyDialog from '../parties/CreatePartyDialog.tsx';
import { QuotationDemoNotice } from '../quotations/QuotationList.tsx';
import { QuoteField } from '../quotations/QuotationEditorFields.tsx';
import { quotationDateLabel } from '../quotations/quotationViewModel.ts';
import { voucherDemoDirectoryContact } from '../quotations/QuotationEditor.tsx';
import { VoucherBillTo } from './VoucherBillTo.tsx';
import { VoucherPaymentMode } from './VoucherPaymentFields.tsx';
import { VoucherNumberingFields } from './VoucherQuickSettingsPanels.tsx';
import { useVoucherRange, VoucherRangeControls } from './VoucherRangeControls.tsx';
import type { DemoSalesInvoice, PaymentInSnapshot } from './salesVoucherPreview.ts';

type Numbering = VoucherQuickSettingsDraft['numbering'];
type AllocationFields = { received: string; discount: string };
type SettlementSortColumn = 'date' | 'dueDate';
const emptyAllocation: AllocationFields = { received: '', discount: '' };
const paymentAmount = (value: string) => value.trim() ? parseExactScaledDecimal(value, 2) ?? NaN : 0;
const errorsForRange = 'Enter both dates and choose an end date on or after the start date.';

export function PaymentInSettings({ initial, onSave, onClose }: {
  initial: Numbering; onSave: (value: Numbering) => void; onClose: () => void;
}) {
  return <PreviewDraftDialog title="Quick Payment In Settings" className="pos-modal expense-dialog" initial={{ numbering: initial }}
    schema={voucherQuickSettingsSchema.pick({ numbering: true })} onClose={onClose} saveLabel="Save" disablePristineSave
    onSave={({ numbering }) => { onSave(numbering); return true; }}>
    {(value, set, errors) => <div className="pos-modal-content">
      <VoucherNumberingFields name="Payment In" description="Set the prefix and starting sequence for new receipts."
        value={value.numbering} fallback={initial ?? { prefix: '', sequence: '1' }} errors={errors} onChange={numbering => set('numbering', numbering)} />
    </div>}
  </PreviewDraftDialog>;
}

export function PaymentInEditor({ initial, number, today, contacts, invoices, partyWorkspace, backTo, numbering,
  numberTaken, onSettings, onContact, onSave, onSaved }: {
  initial?: PaymentInSnapshot | undefined; number: string; today: string; backTo: string; numbering: Numbering;
  contacts: readonly QuotationDirectoryContact[]; invoices: readonly DemoSalesInvoice[]; partyWorkspace: WorkspaceUIAdapter;
  numberTaken: (number: string) => boolean; onSettings: (value: Numbering) => string;
  onContact: (contact: QuotationDirectoryContact) => void; onSave: (value: PaymentInSnapshot) => string;
  onSaved: (id: string) => void;
}) {
  const [draft, setDraft] = useState(() => ({
    partyId: initial?.partyId ?? '', number: initial?.number ?? number, date: initial?.date ?? today,
    received: initial ? formatScaledInteger(initial.received, 2) : '', discount: initial ? formatScaledInteger(initial.discount, 2) : '',
    mode: initial?.mode ?? 'Cash' as SalesVoucherPaymentMode, notes: initial?.notes ?? '',
    allocations: Object.fromEntries(initial?.allocations.map(row => [row.invoiceId, {
      received: formatScaledInteger(row.received, 2), discount: formatScaledInteger(row.discount, 2),
    }]) ?? []) as Record<string, AllocationFields>,
  }));
  const original = useRef(draft);
  const form = useRef<HTMLFormElement>(null);
  const formId = useId();
  const navigate = useNavigate();
  const [attempted, setAttempted] = useState(false);
  const [settings, setSettings] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [partyOpen, setPartyOpen] = useState(false);
  const [partySearch, setPartySearch] = useState('');
  const [createParty, setCreateParty] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [sort, setSort] = useState<{ column: SettlementSortColumn; descending: boolean }>({ column: 'date', descending: true });
  const [saved, setSaved] = useState<string | null>(null);
  const range = useVoucherRange(today, 'All Dates');
  const action = useUIAction();
  const change = (value: Partial<typeof draft>) => setDraft(current => ({ ...current, ...value }));
  const party = contacts.find(contact => contact.id === draft.partyId) ?? (initial?.party.id === draft.partyId ? initial.party : null);
  const eligible = invoices.filter(invoice => invoice.partyId === draft.partyId && invoice.balance > 0);
  const visible = eligible.filter(invoice => range.includes(invoice.date) && invoice.number.toLowerCase().includes(invoiceSearch.trim().toLowerCase()))
    .sort((a, b) => {
      const left = a[sort.column];
      const right = b[sort.column];
      if (!left && right) return 1;
      if (left && !right) return -1;
      const order = left && right ? left.localeCompare(right) : 0;
      return (sort.descending ? -1 : 1) * (order || a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'en', { numeric: true }));
    });
  const allocations = Object.entries(draft.allocations).map(([invoiceId, value]) => ({
    invoiceId, received: paymentAmount(value.received), discount: paymentAmount(value.discount),
  }));
  const received = paymentAmount(draft.received), discount = paymentAmount(draft.discount);
  const parsed = paymentInPreviewSchema.safeParse({ ...draft, received, discount, allocations });
  const validation: Record<string, string> = {};
  if (!parsed.success) for (const issue of parsed.error.issues) {
    const [field, index, column] = issue.path;
    const key = field === 'allocations' && typeof index === 'number' ? String(allocations[index]?.invoiceId) + '.' + String(column) : String(field);
    validation[key] ??= issue.message;
  }
  const dateError = draft.date > today ? 'Payment date cannot be in the future.' : '';
  if (dateError) validation.date = dateError;
  if (numberTaken(draft.number)) validation.number = 'This payment number already exists.';
  const validAllocations = allocations.every(row => Number.isSafeInteger(row.received) && Number.isSafeInteger(row.discount) &&
    row.received >= 0 && row.discount >= 0 && row.received <= 999_999_999_999 && row.discount <= 999_999_999_999);
  const allocated = validAllocations ? sumPaise(allocations.map(row => row.received)) : 0;
  const appliedDiscount = validAllocations ? sumPaise(allocations.map(row => row.discount)) : 0;
  for (const row of allocations) {
    const invoice = eligible.find(entry => entry.id === row.invoiceId);
    if (invoice && invoice.date <= draft.date && validAllocations && sumPaise([row.received, row.discount]) <= invoice.balance) continue;
    validation[row.invoiceId + '.received'] ??= invoice && invoice.date > draft.date
      ? 'Payment cannot settle an invoice dated after it.' : 'Enter amounts within the invoice balance.';
  }
  if (allocated > received) validation.received = 'Allocated receipts exceed Amount Received.';
  if (appliedDiscount !== discount) validation.discount = 'Match the payment discount to the discounts allocated to invoices.';
  const errors = attempted ? validation : {};
  const allocationByInvoice = new Map(allocations.map(row => [row.invoiceId, row]));
  const sortHeader = (column: SettlementSortColumn, label: string) => (
    <th scope="col" aria-sort={sort.column === column ? sort.descending ? 'descending' : 'ascending' : undefined}>
      <Button type="button" aria-label={'Sort invoices by ' + label.toLowerCase()}
        onClick={() => setSort(current => ({ column, descending: current.column === column ? !current.descending : false }))}>
        {label} {sort.column === column && (sort.descending ? <ArrowDown size={13} /> : <ArrowUp size={13} />)}
      </Button>
    </th>
  );
  const hasAllocations = allocations.length > 0;
  const selectable = visible.filter(row => row.date <= draft.date || row.id in draft.allocations);
  const allSelected = selectable.length > 0 && selectable.every(row => row.id in draft.allocations);
  const pickParty = (id: string) => {
    if (!initial && id !== draft.partyId) change({ partyId: id, allocations: {} });
  };
  const openParty = () => { setPartySearch(''); setPartyOpen(true); };
  const toggle = (rows: readonly DemoSalesInvoice[], checked: boolean) => {
    const next = { ...draft.allocations };
    let remaining = Number.isSafeInteger(received) ? Math.max(0, sumPaise([received, -allocated])) : 0;
    let remainingDiscount = Number.isSafeInteger(discount) ? Math.max(0, sumPaise([discount, -appliedDiscount])) : 0;
    for (const invoice of rows) {
      if (!checked) { delete next[invoice.id]; continue; }
      if (next[invoice.id] || invoice.date > draft.date) continue;
      const applied = Math.min(invoice.balance, remaining);
      const waived = Math.min(sumPaise([invoice.balance, -applied]), remainingDiscount);
      next[invoice.id] = { received: formatScaledInteger(applied, 2), discount: formatScaledInteger(waived, 2) };
      remaining = sumPaise([remaining, -applied]);
      remainingDiscount = sumPaise([remainingDiscount, -waived]);
    }
    change({ allocations: next });
  };
  const updateAllocation = (id: string, field: keyof AllocationFields, value: string) =>
    change({ allocations: { ...draft.allocations, [id]: { ...draft.allocations[id] ?? emptyAllocation, [field]: value } } });

  const clean = () => { original.current = draft; };
  const submit = (redirect = false) => action.run(() => {
    const hiddenError = allocations.some(row => validation[row.invoiceId + '.received'] || validation[row.invoiceId + '.discount']);
    if (!parsed.success || Object.keys(validation).length || !party) {
      setAttempted(true);
      if (hiddenError) { range.setPeriod('All Dates'); setInvoiceSearch(''); }
      if (!party) openParty();
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
      return false;
    }
    const selected = parsed.data.allocations.filter(row => row.received > 0 || row.discount > 0);
    const id = onSave({ ...parsed.data, party: quotationContactSchema.parse(party), allocations: selected,
      invoices: eligible.filter(invoice => selected.some(row => row.invoiceId === invoice.id)) });
    clean();
    if (redirect) setSaved(id);
    return true;
  }, draft);
  useEffect(() => { if (saved) onSaved(saved); }, [onSaved, saved]);

  return <UnsavedDraftScope dirty={draft !== original.current && !saved} savingDisabled={action.pending || Boolean(saved)} onSave={() => submit()} onDiscard={clean}>
    <section className="workspace-list-panel quote-list sales-voucher-panel">
      <WorkspaceHeader title={(initial ? 'Edit Payment In' : 'Record Payment In') + (draft.number ? ' #' + draft.number : '')}
        className="quote-header" leading={<WorkspaceBackButton to={backTo} label="Back" className="quote-back" />}
        actionsClassName="quote-toolbar" actions={<>
          <IconButton type="button" variant="neutral" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => setShortcuts(true)}><Keyboard size={16} /></IconButton>
          <Button type="button" variant="neutral" onClick={() => setSettings(true)}><Settings size={15} />Settings</Button>
          <Button type="button" variant="neutral" onClick={() => { void navigate(backTo); }}>Cancel</Button>
          <Button type="submit" variant="primary" form={formId} pending={action.pending} disabled={Boolean(saved)}>Save</Button>
        </>} />
      <QuotationDemoNotice />
      <WorkspaceForm id={formId} ref={form} className="payment-in-draft" inert={action.pending || Boolean(saved)} onSubmit={() => submit(true)}>
        <div className="payment-in-form-grid">
          <div className="sales-voucher-card">
            <VoucherBillTo party={party} heading="Party Name" compact error={errors.partyId} changeDisabled={Boolean(initial)}
              {...(!initial && party && { onClear: () => pickParty('') })}
              details={<p className="text-xs text-ink-muted">Current Balance {formatINR(sumPaise(eligible.map(row => row.balance)))}</p>}
              picker={{ open: partyOpen, search: partySearch, rows: contacts.filter(row =>
                (row.name + ' ' + row.phone).toLowerCase().includes(partySearch.trim().toLowerCase())),
              onOpen: openParty, onClose: () => setPartyOpen(false), onSearch: setPartySearch,
              onSelect: row => pickParty(row.id), onCreate: () => setCreateParty(true) }} />
            <div className="payment-in-amounts p-3 pt-0">
              <QuoteField label="Amount Received" inputMode="decimal" placeholder="0" maxLength={16} disabled={!party} error={errors.received}
                value={draft.received} onChange={event => change({ received: event.target.value })} />
              <FieldHint label="Payment In Discount" hint="A discount is an amount waived when settling an invoice.">
                <QuoteField label="Payment In Discount" className="pr-9" inputMode="decimal" placeholder="0" maxLength={16} disabled={!party} error={errors.discount}
                  value={draft.discount} onChange={event => change({ discount: event.target.value })} />
              </FieldHint>
              <p className="col-span-full text-xs text-ink-muted">Allocate any payment discount to the invoices below.</p>
            </div>
          </div>
          <div className="sales-voucher-card grid content-start gap-3 p-3">
            <div className="payment-in-fields">
              <QuoteField label="Payment Date" type="date" max={today} value={draft.date} error={errors.date} onChange={event => change({ date: event.target.value })} />
              <VoucherPaymentMode value={draft.mode} onChange={mode => change({ mode })} />
              <QuoteField label="Payment In Number" maxLength={64} value={draft.number} error={errors.number} onChange={event => change({ number: event.target.value })} />
            </div>
            <OutlinedField label="Notes" error={errors.notes}><FormTextarea className="quote-field" placeholder="Enter Notes" rows={3} maxLength={4000}
              value={draft.notes} onChange={event => change({ notes: event.target.value })} /></OutlinedField>
          </div>
        </div>
        {!party ? <div className="payment-empty"><ClipboardList size={36} aria-hidden="true" />
          <h2>No party selected</h2><p>Select a party to see outstanding invoices.</p>
          <Button type="button" variant="primary" onClick={openParty}>Select Party</Button>
        </div> : <section className="sales-voucher-card payment-settlement" aria-labelledby="payment-settlement-title">
          <WorkspaceHeader title="Settle invoices with this payment" titleId="payment-settlement-title" className="quote-header px-3 pt-3" />
          <WorkspaceFilterSection className="quote-toolbar px-2" label="Invoice settlement filters">
            {filterOpen ? <WorkspaceDirectorySearch label="Search invoices" placeholder="Invoice number" value={invoiceSearch}
              onChange={setInvoiceSearch} inputProps={{ type: 'search', autoFocus: true, onKeyDown: event => {
                if (event.key === 'Escape') { event.preventDefault(); setFilterOpen(false); setInvoiceSearch(''); }
                if (event.key === 'Enter') event.preventDefault();
              } }} />
              : <IconButton type="button" variant="neutral" aria-label="Search invoices" title="Search invoices" onClick={() => setFilterOpen(true)}><Search size={15} /></IconButton>}
            <VoucherRangeControls label="Invoice" value={range} allDatesLabel="Select Date Range" />
          </WorkspaceFilterSection>
          {range.invalid && <p role="alert" className="quote-error">{errorsForRange}</p>}
          {errors.allocations && <p role="alert" className="quote-error">{errors.allocations}</p>}
          <WorkspaceTable label="Invoices available to settle" className="quote-table-region" tableClassName="quote-table" header={<tr>
            <th scope="col"><FormInput type="checkbox" aria-label="Select all available invoices" checked={allSelected}
              disabled={!selectable.length} onChange={event => toggle(selectable, event.target.checked)} /></th>
            {sortHeader('date', 'Date')}{sortHeader('dueDate', 'Due Date')}
            <th scope="col">Invoice #</th><th scope="col">Invoice Amount</th>
            <th scope="col">Discount</th><th scope="col">Amount Received</th>
          </tr>}>
            {visible.map(invoice => {
              const row = draft.allocations[invoice.id];
              const allocation = allocationByInvoice.get(invoice.id);
              const pending = allocation && !validation[invoice.id + '.received'] && !validation[invoice.id + '.discount']
                ? sumPaise([invoice.balance, -allocation.received, -allocation.discount]) : invoice.balance;
              return <tr key={invoice.id}>
                <td><FormInput type="checkbox" aria-label={'Settle invoice ' + invoice.number} checked={Boolean(row)}
                  disabled={!row && invoice.date > draft.date} onChange={event => toggle([invoice], event.target.checked)} /></td>
                <td>{quotationDateLabel(invoice.date)}</td><td>{invoice.dueDate && quotationDateLabel(invoice.dueDate)}</td><td>{invoice.number}</td>
                <td><span className="inline-flex flex-wrap items-baseline gap-x-2">
                  <span className="whitespace-nowrap">{formatINR(invoice.total)}</span>
                  {pending > 0 && <span className="whitespace-nowrap text-danger">({formatINR(pending)} pending)</span>}
                </span></td>
                <td><QuoteField label={'Discount for ' + invoice.number} aria-label={'Discount for ' + invoice.number} disabled={!row}
                  inputMode="decimal" maxLength={16} placeholder="0" value={row?.discount ?? ''} error={errors[invoice.id + '.discount']}
                  onChange={event => updateAllocation(invoice.id, 'discount', event.target.value)} /></td>
                <td><QuoteField label={'Amount for ' + invoice.number} aria-label={'Amount for ' + invoice.number} disabled={!row}
                  inputMode="decimal" maxLength={16} placeholder="0" value={row?.received ?? ''} error={errors[invoice.id + '.received']}
                  onChange={event => updateAllocation(invoice.id, 'received', event.target.value)} /></td>
              </tr>;
            })}
            {!visible.length && <tr><td colSpan={7} className="quote-empty">{eligible.length ? 'No invoices match these filters.' : 'No outstanding invoices for this party.'}</td></tr>}
          </WorkspaceTable>
          {received > 0 && <div className="payment-settlement-summary">
            <span>Amount Applied <strong>{formatINR(allocated)}</strong></span>
            <span>Unallocated Advance <strong>{formatINR(Math.max(0, sumPaise([received, -allocated])))}</strong></span>
            {hasAllocations && <Button type="button" variant="neutral" onClick={() => change({ allocations: {} })}>Clear allocations</Button>}
          </div>}
        </section>}
      </WorkspaceForm>
      {settings && <PaymentInSettings initial={numbering} onClose={() => setSettings(false)} onSave={value => {
        const next = onSettings(value);
        if (!initial) change({ number: next });
      }} />}
      {createParty && <WorkspaceUIProvider value={partyWorkspace}>
        <CreatePartyDialog wholeDayCredit onClose={() => setCreateParty(false)} onSave={details => {
          const contact = voucherDemoDirectoryContact(uuidv7(), details);
          onContact(contact);
          pickParty(contact.id);
          return true;
        }} />
      </WorkspaceUIProvider>}
      <KeyboardShortcuts open={shortcuts} onClose={() => setShortcuts(false)} onToggle={() => setShortcuts(value => !value)} groups={BUSINESS_SHORTCUT_GROUPS} />
    </section>
  </UnsavedDraftScope>;
}

