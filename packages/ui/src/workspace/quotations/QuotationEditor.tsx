import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import { calendarDaySchema, defaultQuotationPreferences, quotationContactSchema, type PartyPreviewDraft, type QuotationCatalogueItem, type QuotationContact, type QuotationDirectoryContact, type QuotationDraft } from '@pos/contracts';
import { formatScaledInteger, invoiceDueDate, mulDiv, parseExactScaledDecimal } from '@pos/domain';
import { uuidv7 } from 'uuidv7';
import { Button, IconButton } from '../../components/Button.tsx';
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx';
import { UnsavedDraftScope } from '../../components/UnsavedDraftScope.tsx';
import { WorkspaceForm } from '../../components/WorkspaceForm.tsx';
import { useUIAction } from '../../hooks/useUIAction.ts';
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts';
import { InvoiceItemPicker, type InvoiceItemCatalog, type InvoiceItemSelection } from '../sales/InvoiceItemPicker.tsx';
import { HsnFinder } from '../inventory/HsnFinder.tsx';
import CreatePartyDialog, { emptyPartyDraft } from '../parties/CreatePartyDialog.tsx';
import { emptyPartyAddress, formatPartyAddress, partyCreditPeriodDays } from '../parties/partyForm.ts';
import type { PartyRow } from '../types.ts';
import type { WorkspaceUIAdapter } from '../WorkspaceContext.ts';
import { WorkspaceUIProvider } from '../WorkspaceUI.tsx';
import { VoucherEditorDetails, VoucherEditorHeader, VoucherEditorLayout, VoucherEditorPanel, VoucherEditorSection, type VoucherEditorMode } from '../sales/VoucherEditorLayout.tsx';
import { VoucherBillTo } from '../sales/VoucherBillTo.tsx';
import type { VoucherQuickSettingsSection } from '../sales/VoucherQuickSettingsPanels.tsx';
import { workspaceButton } from '../workspaceControls.ts';
import { QuotationDocument } from './QuotationDocument.tsx';
import { QuotationDates, QuotationFooter, QuotationLines } from './QuotationEditorFields.tsx';
import { QuotationCatalogueDialog } from './QuotationCatalogueDialog.tsx';
import { QuotationQuickSettings } from './QuotationQuickSettings.tsx';
import { QuotationShippingDialog } from './QuotationShippingDialog.tsx';
import type { VoucherBankActions } from '../sales/VoucherDocumentOptions.tsx';
import { QuotationDemoNotice, quotationShortcuts } from './QuotationList.tsx';
import { quotationInput, quotationItemLine, validateQuotation, type QuotationInput, type QuotationSnapshot } from './quotationViewModel.ts';
import { readSalesReturnRefund, SalesReturnLink, SalesReturnRefund, type SalesReturnRefundFields } from '../sales/SalesReturnPreviewFields.tsx';
import type { DemoSalesInvoice, SalesReturnSettlement } from '../sales/salesVoucherPreview.ts';

const noStockLocations = async () => [];
const controls = [{ title: 'Quotation editor', items: [{ label: 'Add selected items', keys: ['F7'] }] }, ...quotationShortcuts];
const salesReturnControls = [...BUSINESS_SHORTCUT_GROUPS,
  { title: 'Sales Return editor', items: [{ label: 'Add selected items', keys: ['F7'] }] },
] as const;
export function voucherDemoPartyRow(contact: QuotationDirectoryContact): PartyRow {
  const details = contact.details ?? {
    ...emptyPartyDraft(false), name: contact.name, phone: contact.phone,
    creditPeriod: String(contact.creditDays), billing: { ...emptyPartyAddress(), address: contact.address },
    shipping: contact.shippingAddress ? [{ ...emptyPartyAddress(), address: contact.shippingAddress, name: contact.name }] : [],
  };
  return {
    id: contact.id, name: details.name, phone: details.phone, type: details.type, category: details.category,
    direction: 'settled', displayBalance: details.openingBalance, details,
  };
}

export function voucherDemoDirectoryContact(id: string, details: PartyPreviewDraft): QuotationDirectoryContact {
  const creditDays = partyCreditPeriodDays(details);
  if (!quotationContactSchema.shape.creditDays.safeParse(creditDays).success)
    throw new Error('The credit period must be no more than 9999 days.');
  const shipping = details.shipping.find(address => address.isDefault) ?? details.shipping[0];
  return {
    id, name: details.name, phone: details.phone, creditDays, details,
    address: formatPartyAddress(details.billing), shippingAddress: shipping ? formatPartyAddress(shipping) : '',
  };
}

export function QuotationEditor({ initial, editing, sourceNumber, today, backTo, scope, contacts, partyWorkspace, catalog, onContact, onItem, onSave, onSaved, numberTaken, accounts,
  settingsIndustry = defaultQuotationPreferences.industry, salesReturn, live = false, resolveContact }: {
  initial: QuotationDraft; editing: boolean; sourceNumber?: string | undefined; today: string; backTo: string; scope: string; settingsIndustry?: string;
  contacts: readonly QuotationDirectoryContact[]; partyWorkspace: WorkspaceUIAdapter; catalog: InvoiceItemCatalog;
  /** Omitted for saved quotations: parties and items come from the business, not the demo. */
  onContact?: ((value: QuotationDirectoryContact) => void) | undefined; onItem?: ((value: QuotationCatalogueItem) => void) | undefined;
  onSave: (snapshot: QuotationSnapshot, next?: boolean, settlement?: SalesReturnSettlement) => string | Promise<string>;
  /** Saved (not demo) quotation: no demo notice, and the number is issued by the device series. */
  live?: boolean;
  /** Reads a party's full details when it is picked from a summary list. */
  resolveContact?: ((id: string) => Promise<QuotationContact>) | undefined; onSaved?: (id: string, next: boolean) => void;
  numberTaken: (number: string) => boolean;
  accounts?: VoucherBankActions;
  salesReturn?: {
    initial?: SalesReturnSettlement | undefined;
    invoices: readonly DemoSalesInvoice[];
    businessName: string;
    numbering: typeof defaultQuotationPreferences.numbering;
    onNumbering: (value: typeof defaultQuotationPreferences.numbering) => string;
  };
}) {
  const invoice = sourceNumber !== undefined;
  const documentName = salesReturn ? 'Sales Return' : invoice ? 'Invoice' : 'Quotation';
  const [draft, setDraft] = useState(() => quotationInput(initial));
  const [linkedId, setLinkedId] = useState(salesReturn?.initial?.invoiceId ?? '');
  const [manualAmount, setManualAmount] = useState(() => salesReturn?.initial?.manualAmountPaise === undefined
    ? '' : formatScaledInteger(salesReturn.initial.manualAmountPaise, 2));
  const [refund, setRefund] = useState<SalesReturnRefundFields>(() => ({
    amount: salesReturn?.initial ? formatScaledInteger(salesReturn.initial.refund.amount, 2) : '',
    full: false, mode: salesReturn?.initial?.refund.mode ?? 'Cash',
  }));
  const revision = useMemo(() => ({ draft, linkedId, refund, manualAmount }), [draft, linkedId, refund, manualAmount]);
  const original = useRef(revision);
  const [mode, setMode] = useState<VoucherEditorMode>('edit');
  const [attempted, setAttempted] = useState(false);
  const [partyDialog, setPartyDialog] = useState<'new' | 'edit' | null>(null);
  const [itemPicker, setItemPicker] = useState<'browse' | 'scan' | null>(null);
  const [shippingOpen, setShippingOpen] = useState(false);
  const [partyOpen, setPartyOpen] = useState(false);
  const [partySearch, setPartySearch] = useState('');
  const [hsnLine, setHsnLine] = useState<number | null>(null);
  const [settings, setSettings] = useState<VoucherQuickSettingsSection | null>(null);
  const [industry, setIndustry] = useState(settingsIndustry);
  const [shortcuts, setShortcuts] = useState(false);
  const [destination, setDestination] = useState<{ id: string; next: boolean } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const titleId = id + '-title';
  const modeId = id + '-mode';
  const action = useUIAction();
  const editedParty = partyDialog === 'edit' && draft.party
    ? contacts.find(contact => contact.id === draft.party?.id) ?? draft.party : null;
  const validation = validateQuotation(draft, today, numberTaken, invoice, salesReturn ? { manualAmount: linkedId ? null : manualAmount } : undefined);
  const linkedInvoice = salesReturn?.invoices.find(row => row.id === linkedId && row.partyId === draft.party?.id);
  if (linkedId && !linkedInvoice) validation.errors.invoice = 'Choose an available invoice for this party.';
  if (linkedInvoice && draft.date < linkedInvoice.date) validation.errors.date = 'Return date must be on or after the source invoice date.';
  if (linkedInvoice) for (const [index, line] of draft.lines.entries()) {
    const maximum = linkedInvoice.lines.find(row => row.itemId === line.itemId)?.qtyMilli ?? 0;
    if ((parseExactScaledDecimal(line.quantity, 3) ?? 0) > maximum) {
      validation.errors['lines.' + index + '.quantity'] = 'Enter up to ' + formatScaledInteger(maximum, 3) + ' ' + line.unit + '.';
    }
  }
  const pricedRefund = salesReturn ? readSalesReturnRefund(refund, validation.snapshot?.totals.totalPaise ?? 0, Boolean(linkedId)) : null;
  if (pricedRefund?.error) validation.errors.refund = pricedRefund.error;
  const valid = validation.snapshot && Object.keys(validation.errors).length === 0;
  const errors = attempted ? validation.errors : {};
  const change = (patch: Partial<QuotationInput>) => setDraft(current => ({ ...current, ...patch }));
  const clean = () => { original.current = revision; };
  const linkInvoice = (value: string) => {
    const source = salesReturn?.invoices.find(row => row.id === value);
    setLinkedId(value);
    if (!value) { change({ lines: [], charges: [], discount: null, roundAdjustment: '0', roundOff: false }); return; }
    if (!source) return;
    setRefund({ amount: '', mode: 'Cash', full: false });
    change({ lines: quotationInput({ ...initial, lines: source.lines }).lines, supplyType: source.supplyType,
      charges: [], discount: null, roundAdjustment: '0', roundOff: false });
  };
  const selectParty = (contact: QuotationContact, updating: boolean) => {
    let expiresOn = draft.expiresOn;
    if (!salesReturn && !updating && calendarDaySchema.safeParse(draft.date).success) {
      try { expiresOn = contact.creditDays ? invoiceDueDate(draft.date, contact.creditDays) : ''; }
      catch { /* The validity date can be entered directly. */ }
    }
    const shippingAddress = updating && draft.shippingAddress !== draft.party?.shippingAddress
      ? draft.shippingAddress : contact.shippingAddress;
    const unlink = linkedId && contact.id !== draft.party?.id;
    if (unlink) setLinkedId('');
    change({ party: quotationContactSchema.parse(contact), shippingAddress, expiresOn, validFor: updating ? draft.validFor : null,
      ...(unlink && { lines: [] }) });
    setPartyOpen(false);
  };
  const openParty = () => {
    setPartySearch('');
    setPartyOpen(true);
  };
  const revealErrors = () => {
    setAttempted(true);
    setMode('edit');
    if (validation.errors.party && !partyOpen) openParty();
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid=true], [data-pricing-error]')?.focus());
  };
  const save = (next?: boolean) => action.run(async () => {
    if (!valid || !validation.snapshot) { revealErrors(); return false; }
    const savedId = await onSave(validation.snapshot, next, pricedRefund?.value && {
      invoiceId: linkedId, refund: pricedRefund.value, manualAmountPaise: validation.manualAmountPaise,
    });
    clean();
    if (next !== undefined) setDestination({ id: savedId, next });
    return true;
  }, revision);
  useEffect(() => {
    if (destination) onSaved?.(destination.id, destination.next);
  }, [destination, onSaved]);
  const selection = draft.lines.flatMap(line => {
    const item = catalog.items.find(entry => entry.id === line.itemId);
    if (!item) return [];
    const quantity = parseExactScaledDecimal(line.quantity, 3);
    return [{ item, quantity: quantity !== null && quantity > 0 ? quantity : 1000, quantities: {} }];
  });
  const selectItems = (items: InvoiceItemSelection[]) => {
    const chosen = new Map(items.map(item => [item.item.id, item]));
    const next = draft.lines.flatMap(line => {
      const choice = chosen.get(line.itemId);
      if (!choice) return [];
      chosen.delete(line.itemId);
      const pickerOriginal = selection.find(row => row.item.id === line.itemId);
      return [choice.quantity === pickerOriginal?.quantity ? line : { ...line, quantity: quotationItemLine(choice).quantity }];
    });
    change({ lines: [...next, ...Array.from(chosen.values(), quotationItemLine)] });
    setItemPicker(null);
  };
  const saveNew = () => { void save(true); };
  const saving = action.pending || destination !== null;
  const partyQuery = partySearch.trim().toLowerCase();
  const returnDocument = salesReturn && pricedRefund?.value
    ? { type: 'sales-return' as const, invoiceNumber: linkedInvoice?.number, refund: pricedRefund.value, businessName: salesReturn.businessName }
    : undefined;
  const settingsButton = salesReturn && <IconButton type="button" variant="neutral" aria-label="Invoice details settings" title="Invoice details settings"
    onClick={() => setSettings('invoice')}><Settings size={15} /></IconButton>;

  return <UnsavedDraftScope dirty={revision !== original.current && !destination} savingDisabled={saving} onSave={() => save()} onDiscard={clean}>
    <VoucherEditorLayout titleId={titleId} className="quote-editor">
      <VoucherEditorHeader title={salesReturn ? (editing ? 'Edit Sales Return' : 'Create Sales Return') :
        invoice ? 'Create Sales Invoice' : editing ? 'Update Quotation / Estimate' : 'Create Quotation / Estimate'} titleId={titleId}
        backTo={backTo} modeId={modeId} mode={mode} previewDisabled={saving}
        onModeChange={newMode => {
          if (newMode === 'preview' && !valid) { revealErrors(); return; }
          setMode(newMode);
        }}
        settingsLabel={invoice || salesReturn ? 'Quick Settings' : 'Quick quotation settings'} onSettings={() => setSettings('invoice')}
        shortcutsOpen={shortcuts} onShortcuts={() => setShortcuts(true)}>
        {!editing && <Button type="button" className={workspaceButton + ' bg-bg'} disabled={saving} onClick={saveNew}>Save &amp; New</Button>}
        <Button type="submit" form={id} className={workspaceButton + ' border-primary bg-primary text-white'} pending={action.pending}
          disabled={destination !== null}>{editing && !salesReturn ? 'Update Quotation' : 'Save'}</Button>
      </VoucherEditorHeader>
      {!live && <QuotationDemoNotice />}
      <WorkspaceForm ref={form} id={id} className="flex min-h-0 flex-1 flex-col" inert={saving} onSubmit={() => save(false)}>
        <VoucherEditorPanel modeId={modeId} mode="preview" className="quote-document-scroll" hidden={mode !== 'preview'}>
          {mode === 'preview' && validation.snapshot && <QuotationDocument snapshot={validation.snapshot} sourceNumber={sourceNumber} salesReturn={returnDocument} />}
        </VoucherEditorPanel>
        <VoucherEditorPanel modeId={modeId} mode="edit" className="quote-editor-body" hidden={mode !== 'edit'}>
          <VoucherEditorDetails billing={
            <VoucherBillTo party={draft.party} address={draft.party?.address} error={errors.party}
              onSettings={() => setSettings('party')} onEditParty={onContact && (() => setPartyDialog('edit'))}
              picker={{ open: partyOpen, search: partySearch,
                rows: contacts.filter(contact => contact.name.toLowerCase().includes(partyQuery) || contact.phone.includes(partyQuery)),
                onOpen: openParty, onClose: () => setPartyOpen(false), onSearch: setPartySearch,
                onSelect: row => {
                  if (resolveContact) {
                    void action.run(async () => { selectParty(await resolveContact(row.id), false); return true; }, row);
                    return;
                  }
                  const contact = contacts.find(candidate => candidate.id === row.id);
                  if (contact) selectParty(contact, false);
                }, onCreate: onContact && (() => setPartyDialog('new')) }} />
          } shipping={draft.party && <VoucherEditorSection heading="Ship To"
              actions={<Button type="button" variant="neutral" onClick={() => setShippingOpen(true)}>Change Shipping Address</Button>}>
              <div className="quote-party-summary p-3"><strong>{draft.party.name}</strong>
                <p>{draft.shippingAddress || draft.party.address || 'No shipping address'}</p><p>{draft.party.phone}</p>
              </div>
            </VoucherEditorSection>}
            details={<QuotationDates draft={draft} today={today} errors={errors} change={change} invoice={invoice} actions={settingsButton} numberLocked={live}
              salesReturn={salesReturn && <SalesReturnLink invoices={salesReturn.invoices} partyId={draft.party?.id}
                value={linkedId} onChange={linkInvoice} error={errors.invoice} />} />}
          />
          <QuotationLines draft={draft} errors={errors} snapshot={validation.snapshot} invoice={invoice} salesReturn={Boolean(salesReturn)} linked={Boolean(linkedId)}
            actions={salesReturn && <IconButton type="button" variant="neutral" aria-label="Item table settings" title="Item table settings"
              onClick={() => setSettings('items')}><Settings size={15} /></IconButton>}
            changeLine={(index, patch) => {
              const pricingChanged = ['quantity', 'rate', 'tax', 'discount', 'rateIsInclusive'].some(key => key in patch);
              const resolved = validation.snapshot?.draft.lines[index];
              change({ lines: draft.lines.map((line, cursor) => {
                if (cursor !== index) return line;
                const resetAmount = pricingChanged && line.amountInput
                  ? { amountInput: undefined, rate: resolved ? formatScaledInteger(resolved.ratePaise, 2) : line.rate } : {};
                const source = linkedInvoice?.lines.find(row => row.itemId === line.itemId);
                const quantity = patch.quantity ? parseExactScaledDecimal(patch.quantity, 3) : null;
                const prorated = source?.discount.type === 'amount' && quantity !== null && quantity > 0 && quantity <= source.qtyMilli
                  ? { discount: { type: 'amount' as const, amount: formatScaledInteger(mulDiv(source.discount.amountPaise, quantity, source.qtyMilli), 2) } } : {};
                return { ...line, ...resetAmount, ...patch, ...prorated };
              }) });
            }}
            remove={index => change({ lines: draft.lines.filter((_, cursor) => cursor !== index) })}
            add={() => setItemPicker('browse')} scan={() => setItemPicker('scan')} onHsn={setHsnLine} />
          {errors.pricing && <p className="quote-error quote-pricing-error" tabIndex={-1} data-pricing-error role="alert">{errors.pricing}</p>}
          <QuotationFooter draft={draft} totals={validation.snapshot?.totals} errors={errors} change={change} accounts={accounts} invoice={invoice}
            salesReturn={Boolean(salesReturn)} linked={Boolean(linkedId)}
            manualTotal={salesReturn && !linkedId && !draft.lines.length ? { value: manualAmount, onChange: setManualAmount } : undefined} settlement={salesReturn &&
              <SalesReturnRefund draft={refund} total={validation.snapshot?.totals.totalPaise ?? 0} error={errors.refund} linked={Boolean(linkedId)} onChange={setRefund} />} />
        </VoucherEditorPanel>
      </WorkspaceForm>
      {partyDialog && <WorkspaceUIProvider value={partyWorkspace}>
        <CreatePartyDialog {...(editedParty && { initial: voucherDemoPartyRow(editedParty) })} wholeDayCredit onClose={() => setPartyDialog(null)}
          onSave={details => {
            const contact = voucherDemoDirectoryContact(editedParty?.id ?? uuidv7(), details);
            onContact?.(contact);
            selectParty(contact, editedParty !== null);
            return true;
          }} />
      </WorkspaceUIProvider>}
      {shippingOpen && draft.party && <QuotationShippingDialog party={draft.party} address={draft.shippingAddress}
        onClose={() => setShippingOpen(false)} onSave={shippingAddress => change({ shippingAddress })} />}
      {hsnLine !== null && <HsnFinder items={catalog.items} onClose={() => setHsnLine(null)} onSelect={hsn => {
        change({ lines: draft.lines.map((line, index) => index === hsnLine ? { ...line, hsn } : line) });
        setHsnLine(null);
      }} />}
      {itemPicker && <InvoiceItemPicker draftDocument={salesReturn ? 'Sales Return' : 'Quotation'}
        scanMode={itemPicker === 'scan'} scope={scope + ':' + catalog.items.length} loadItems={async () => catalog} loadGodowns={noStockLocations}
        initial={selection} showPurchasePrice={false} onConfirm={selectItems} onClose={() => setItemPicker(null)}
        renderCreateItem={onItem && (onClose => <QuotationCatalogueDialog onClose={onClose} onSave={onItem} />)} />}
      {settings && <QuotationQuickSettings documentName={documentName} initialSection={settings} partyWorkspace={partyWorkspace} onClose={() => setSettings(null)} initial={{
        ...defaultQuotationPreferences, industry, ...(salesReturn ? { numbering: salesReturn.numbering } : { number: draft.number }), supplyType: draft.supplyType,
        trackingColumns: draft.trackingColumns ?? defaultQuotationPreferences.trackingColumns, customFields: draft.customFields ?? [],
        itemCustomFields: draft.itemCustomFields ?? [],
        showPartyPhone: draft.showPartyPhone ?? true,
      }} onSave={({ number, numbering, supplyType, trackingColumns, customFields, itemCustomFields, showPartyPhone, industry }) => {
        setIndustry(industry);
        const fieldIds = new Set(itemCustomFields.map(field => field.id));
        const lines = draft.lines.map(line => line.customValues ? {
          ...line, customValues: Object.fromEntries(Object.entries(line.customValues).filter(([id]) => fieldIds.has(id))),
        } : line);
        const changedNumbering = salesReturn && JSON.stringify(numbering) !== JSON.stringify(salesReturn.numbering);
        const newNumber = changedNumbering ? salesReturn.onNumbering(numbering) : undefined;
        change({ number: live ? draft.number : (!editing ? newNumber : undefined) ?? number ?? draft.number, supplyType: supplyType ?? draft.supplyType, trackingColumns, customFields, itemCustomFields, showPartyPhone, lines });
      }} />}
      <KeyboardShortcuts open={shortcuts} onClose={() => setShortcuts(false)} onToggle={() => setShortcuts(value => !value)} groups={salesReturn ? salesReturnControls : invoice ? [{ ...controls[0]!, title: 'Invoice editor' }] : controls} />
    </VoucherEditorLayout>
  </UnsavedDraftScope>;
}
