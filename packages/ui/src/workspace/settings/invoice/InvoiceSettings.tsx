import { Button, IconButton } from "../../../components/Button.tsx";
import { WorkspaceBackButton } from "../../../components/WorkspaceBackButton.tsx";
import { WorkspaceForm } from "../../../components/WorkspaceForm.tsx";
import { WorkspaceHeader } from "../../../components/WorkspaceHeader.tsx";
import { WorkspaceTabGroup, workspaceTabPanelAttributes } from '../../../components/WorkspaceTabs.tsx'
import { PendingButton } from '../../../components/AsyncState.tsx';
import { useId, useRef, useState } from 'react'
import { Building2, Check, FileText, LayoutTemplate, List, Palette, Printer, Redo2, RotateCcw, Settings2, Undo2, Users } from 'lucide-react'
import { defaultInvoiceDesignerSettings, invoiceDesignerSettingsSchema, INVOICE_SECTIONS, INDUSTRY_TYPES, INVOICE_SIGNATURE_IMAGE_POLICY, type InvoiceSettingsSection } from '@pos/contracts'
import { useWorkspaceUI } from '../../useWorkspaceUI.ts'
import { emptyBusinessSettings } from '../../types.ts'
import { useUIAction } from '../../../hooks/useUIAction.ts'
import { useFormValidation } from '../../../hooks/useFormValidation.ts'
import { useUnsavedClose } from '../../../hooks/useUnsavedClose.tsx'
import { UnsavedNavigation } from '../../../components/UnsavedNavigation.tsx'
import { ConfirmationDialog } from '../../../components/ConfirmationDialog.tsx'
import { useInvoiceSettingsDraft } from './useInvoiceSettingsDraft.ts'
import { InvoicePreview } from './InvoicePreview.tsx'
import { SectionControls } from './SectionControls.tsx'
import { InvoiceOverviewControls } from './InvoiceOverviewControls.tsx'
import { InvoiceMiscContext } from './InvoiceMiscContext.ts'
import { useImagePreview } from '../../../hooks/useImagePreview.ts'
import './invoice-settings.css'

const mobileTabs = [
  { id: 'settings', label: 'settings' },
  { id: 'preview', label: 'preview' },
] as const

const sections = {
  style: { label: 'Style settings', icon: Palette, description: 'Make the invoice feel like your business.' },
  print: { label: 'Print settings', icon: Printer, description: 'Set page spacing and finishing details.' },
  business: { label: 'Business details', icon: Building2, description: 'Choose how your business is presented.' },
  invoice: { label: 'Invoice details', icon: FileText, description: 'Configure references and document information.' },
  party: { label: 'Party details', icon: Users, description: 'Organise buyer and delivery information.' },
  items: { label: 'Item table', icon: List, description: 'Choose columns and the information each row shows.' },
  miscellaneous: { label: 'Miscellaneous', icon: Settings2, description: 'Payment instructions, terms and signatures.' },
}

export default function InvoiceSettingsView({ customize = false }: { customize?: boolean }) {
  const adapter = useWorkspaceUI()
  return <InvoiceEditor key={`${adapter.invoiceSettingsScope}:${customize}`} customize={customize} />
}

function InvoiceEditor({ customize }: { customize: boolean }) {
  const adapter = useWorkspaceUI()
  const state = useInvoiceSettingsDraft(invoiceDesignerSettingsSchema.parse(adapter.invoiceSettings ?? defaultInvoiceDesignerSettings()))
  const { draft } = state
  const action = useUIAction()
  const signatureUpload = useImagePreview(INVOICE_SIGNATURE_IMAGE_POLICY)
  const busy = action.pending || signatureUpload.pending
  const dirty = state.dirty || signatureUpload.pending
  const validation = useFormValidation(invoiceDesignerSettingsSchema, draft)
  const formRef = useRef<HTMLFormElement>(null)
  const [section, setSection] = useState<InvoiceSettingsSection>('style')
  const mobileTabsId = useId()
  const [mobileTab, setMobileTab] = useState<(typeof mobileTabs)[number]['id']>('settings')
  const [resetOpen, setResetOpen] = useState(false)
  const [fitPage, setFitPage] = useState(true)
  const business = adapter.saved ?? emptyBusinessSettings(adapter.currentUser?.name ?? 'Your Business', adapter.currentUser?.phone ?? '')
  const errorLabel = (path: string) => path.startsWith('fields.')
    ? draft.fields[Number(path.split('.')[1])]?.label || 'Custom field'
    : ({ textSize: 'Text size', color: 'Accent color', terms: 'Terms and conditions' }[path] ?? path.replaceAll('.', ' '))
  const save = async () => {
    if (signatureUpload.pending) return false
    if (!state.dirty) return true
    const parsed = validation.validate()
    if (!parsed) {
      const path = validation.firstError ?? ''
      const fieldIndex = path.startsWith('fields.') ? Number(path.split('.')[1]) : -1
      const targetSection = fieldIndex >= 0 ? draft.fields[fieldIndex]?.section : ['font', 'textSize', 'color'].includes(path) ? 'style' : path.startsWith('margins') || ['header', 'footer', 'watermark'].includes(path) ? 'print' : path.startsWith('documentTerms') || ['terms', 'signatureImage'].includes(path) ? 'miscellaneous' : section
      if (targetSection) setSection(targetSection)
      setMobileTab('settings')
      requestAnimationFrame(() => {
        const input = Array.from(formRef.current?.querySelectorAll<HTMLElement>('[name]') ?? []).find((element) => element.getAttribute('name') === path)
        input?.focus(); input?.scrollIntoView({ block: 'nearest' })
      })
      return false
    }
    if (!await action.run(() => adapter.saveInvoiceSettings(parsed), draft)) return false
    state.accept(parsed); validation.reset()
    return true
  }
  const discard = () => { signatureUpload.cancel(); state.discard(); validation.reset() }
  const cancel = useUnsavedClose({ dirty, onClose: () => {}, onSave: save, onDiscard: discard, savingDisabled: busy })
  return <InvoiceMiscContext.Provider value={{ save, dirty: state.dirty, signaturePending: signatureUpload.pending, signatureError: signatureUpload.error, cancelSignature: signatureUpload.cancel, readSignature: (file) => signatureUpload.read(file, (signatureImage) => state.edit({ ...draft, signatureSource: 'upload', signatureImage, signature: true })) }}><section className={`invoice-settings ${customize ? 'invoice-customize-page' : 'invoice-overview-page'}`} aria-labelledby="invoice-settings-heading">
    <WorkspaceHeader
      className="invoice-settings-header"
      titleId="invoice-settings-heading"
      title={<>{customize ? 'Custom Theme Settings' : 'Invoice Settings'} <span>Preview</span></>}
      renderHeading={(heading) => <><div className="invoice-page-title">{customize && <WorkspaceBackButton className="invoice-back" label="Back to Invoice Settings" iconSize={20} to="/app/settings/invoice" />}<div>{heading}<p>{customize ? 'Customize the layout, fields and style of your invoice.' : 'Your invoice, your way. One template for this business.'}</p></div></div></>}
      actionsClassName="invoice-header-actions"
      actions={<>
        <Button type="button" disabled={!state.dirty || busy} onClick={cancel.requestClose}>Cancel</Button>
        <PendingButton pending={action.pending} className="invoice-primary" type="submit" form="invoice-settings-form" disabled={!state.dirty || busy}><Check size={16} />{customize ? 'Save Template' : 'Save Changes'}</PendingButton>
      </>}
    />
    <div className="invoice-session-note">Preview session only · saves last while this workspace is open · A4 sample, no live invoice or payment changes</div>
    <WorkspaceTabGroup id={mobileTabsId} className="invoice-mobile-tabs" label="Editor view"
      options={mobileTabs} value={mobileTab} onChange={setMobileTab} separatePanels />
    <div className={`invoice-editor invoice-show-${mobileTab}`}>
      {customize && <nav className="invoice-section-nav" aria-label="Invoice customization sections">{INVOICE_SECTIONS.map((key) => { const Icon = sections[key].icon; return <Button type="button" key={key} aria-current={section === key ? 'step' : undefined} className={section === key ? 'active' : ''} onClick={() => { setSection(key); setMobileTab('settings') }}><Icon size={17} /><span>{sections[key].label}</span></Button> })}<div className="invoice-nav-tip"><LayoutTemplate size={20} /><strong>One shared template</strong><p>Changes appear instantly in the sample invoice.</p></div></nav>}
      <div {...workspaceTabPanelAttributes(mobileTabsId, "preview", true)} className="invoice-preview-pane"><div className="invoice-preview-toolbar"><span><FileText size={15} /> Live preview</span><div><Button type="button" aria-pressed={fitPage} onClick={() => setFitPage(!fitPage)}>{fitPage ? 'Actual size' : 'Fit page'}</Button><IconButton type="button" title="Undo" aria-label="Undo" disabled={!state.canUndo || busy} onClick={state.undo}><Undo2 size={17} /></IconButton><IconButton type="button" title="Redo" aria-label="Redo" disabled={!state.canRedo || busy} onClick={state.redo}><Redo2 size={17} /></IconButton><Button type="button" disabled={busy} onClick={() => setResetOpen(true)}><RotateCcw size={14} />Reset</Button></div></div><div className={`invoice-preview-scroll ${fitPage ? 'invoice-fit-page' : ''}`}><InvoicePreview draft={draft} business={business} selected={section} /></div><div className="invoice-preview-caption">Sample data · calculated with shared domain rules · not an issued invoice</div></div>
      <WorkspaceForm {...workspaceTabPanelAttributes(mobileTabsId, "settings", true)} id="invoice-settings-form" ref={formRef} noValidate inert={busy} className="invoice-controls" onSubmit={() => { void save() }}>
        {customize && <div className="invoice-controls-heading"><span className="invoice-section-eyebrow">CUSTOMIZE TEMPLATE</span><h2>{sections[section].label}</h2><p>{sections[section].description}</p></div>}
        {Object.keys(validation.errors).length > 0 && <div className="invoice-error-summary" role="alert">{Object.entries(validation.errors).map(([path, message]) => <p key={path}>{errorLabel(path)}: {message}</p>)}</div>}
        {customize ? <SectionControls draft={draft} section={section} change={state.edit} errors={validation.errors} industry={INDUSTRY_TYPES.find((item) => item.id === business.draft.industry)?.label ?? ''} /> : <InvoiceOverviewControls draft={draft} change={state.edit} errors={validation.errors} industry={INDUSTRY_TYPES.find((item) => item.id === business.draft.industry)?.label ?? ''} selectSection={setSection} />}
      </WorkspaceForm>
    </div>
    <UnsavedNavigation dirty={dirty} onSave={save} onDiscard={discard} savingDisabled={busy} />{cancel.confirmation}
    {resetOpen && <ConfirmationDialog title="Reset invoice template?" description="Restore default visibility, labels, order and styles. You can undo this change before saving." confirmLabel="Reset template" onConfirm={() => { state.edit(defaultInvoiceDesignerSettings()); setResetOpen(false); validation.reset() }} onClose={() => setResetOpen(false)} />}
    <span className="invoice-sr-only" aria-live="polite">{state.dirty ? 'Unsaved template changes' : 'Template is saved'}</span>
  </section></InvoiceMiscContext.Provider>
}
