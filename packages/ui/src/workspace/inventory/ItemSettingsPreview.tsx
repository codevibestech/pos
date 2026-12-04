import { Button, IconButton } from "../../components/Button.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { useId, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, Info, Package, Server, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { uuidv7 } from 'uuidv7'
import {
  defaultItemSettingsValues, ITEM_BUILT_IN_FIELDS, ITEM_EXPIRY_ALERT_PRESETS,
  ITEM_STOCK_VALUATION_METHODS, itemSettingsValuesSchema, mergeItemSettings,
  type ItemSettingsValues, type PatchItemSettingsInput,
} from '@pos/contracts'
import { AsyncError, ContentSkeleton, PendingButton } from '../../components/AsyncState.tsx'
import { Modal } from '../../components/Modal.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { useUnsavedClose } from '../../hooks/useUnsavedClose.tsx'
import { itemSettingsQueryKey, type InventoryIntegration } from './InventoryIntegration.ts'
import '../parties/party-dialog.css'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

const basicOptions = [
  ['batchingEnabled', 'Enable Item Batching & Expiry', 'Track manufacturing and expiry dates for each batch'],
  ['expiryAlertEnabled', 'Alert Before Expiry', 'Show an alert before a batch expires'],
  ['serialTrackingEnabled', 'Enable Serial Number/IMEI', 'Track items by serial number or IMEI'],
  ['mrpEnabled', 'MRP', ''],
  ['wholesalePriceEnabled', 'Wholesale Price', ''],
  ['partyWisePriceEnabled', 'Party Wise Item Price', 'Set custom selling prices for individual parties'],
] as const
const valuationLabels: Record<ItemSettingsValues['stockValuationMethod'], string> = {
  'purchase-with-tax': 'Purchase Price With Tax',
  'purchase-without-tax': 'Purchase Price Without Tax',
  'sales-with-tax': 'Sales Price With Tax',
  'sales-without-tax': 'Sales Price Without Tax',
}

export function ItemSettingsPreview({ inventory, initialSection = 'basic', onClose }: {
  inventory?: InventoryIntegration | undefined; initialSection?: 'basic' | 'custom'; onClose: () => void
}) {
  const settings = inventory?.itemSettings
  const cache = useQueryClient()
  const queryKey = itemSettingsQueryKey(settings?.scope)
  const query = useQuery({
    queryKey,
    enabled: Boolean(settings),
    queryFn: () => settings!.load(),
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  if (!settings) return <ItemSettingsForm initial={defaultItemSettingsValues()} version={0} initialSection={initialSection} onClose={onClose} />
  if (!query.isFetchedAfterMount || !query.data || query.isError) {
    return <Modal title="Item Settings" className="party-create-dialog party-settings-dialog" onClose={onClose}>
      {query.isError || query.isPaused
        ? <AsyncError title="Could not load item settings." onRetry={() => { void query.refetch() }} />
        : <ContentSkeleton label="Loading item settings" />}
    </Modal>
  }
  return <ItemSettingsForm initial={query.data.values} version={query.data.version} initialSection={initialSection} live
    invoiceSettingsHref={settings.invoiceSettingsHref}
    save={inventory?.canWrite ? async input => {
      const updated = await settings.save(input)
      cache.setQueryData(queryKey, updated)
      return updated
    } : undefined} onClose={onClose} />
}

function ItemSettingsForm({ initial: loadedValues, version: loadedVersion, initialSection, live = false, invoiceSettingsHref, save, onClose }: {
  initial: ItemSettingsValues
  version: number
  invoiceSettingsHref?: string | undefined
  initialSection: 'basic' | 'custom'
  live?: boolean
  save?: NonNullable<InventoryIntegration['itemSettings']>['save'] | undefined
  onClose: () => void
}) {
  const [{ initial, version }] = useState(() => ({ initial: loadedValues, version: loadedVersion }))
  const [section, setSection] = useState(initialSection)
  const [draft, setDraft] = useState(initial)
  const [expiryDays, setExpiryDays] = useState(String(initial.expiryAlertDays))
  const [failure, setFailure] = useState('')
  const action = useUIAction()
  const expiryOptions = useId()
  const intent = useMemo(() => ({ mutationId: uuidv7() }), [draft, expiryDays])
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial) || expiryDays !== String(initial.expiryAlertDays)
  const change = <K extends keyof ItemSettingsValues>(key: K, value: ItemSettingsValues[K]) =>
    setDraft(current => ({ ...current, [key]: value }))
  const saveDraft = async () => {
    if (!save || !dirty) return !dirty
    const parsed = itemSettingsValuesSchema.safeParse({ ...draft, expiryAlertDays: Number(expiryDays) })
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      setSection(issue?.path[0] === 'customFields' ? 'custom' : 'basic')
      setFailure(issue?.path[0] === 'expiryAlertDays' ? 'Enter a whole number from 1 to 365 for expiry notice.'
        : issue?.path[0] === 'serialFieldLabel' ? 'Enter a serial field label of up to 120 characters.'
        : 'Enter a name for every custom field.')
      return false
    }
    if (!mergeItemSettings(initial, parsed.data)) {
      setSection('custom')
      setFailure('Custom field names must be unique and different from the built-in fields.')
      return false
    }
    const changes = Object.fromEntries(Object.entries(parsed.data).filter(([key, value]) =>
      JSON.stringify(value) !== JSON.stringify(initial[key as keyof ItemSettingsValues]))) as PatchItemSettingsInput['changes']
    if (!Object.keys(changes).length) return true
    return action.run(async () => {
      setFailure('')
      try { await save({ ...intent, baseVersion: version, changes }); return true }
      catch (error) {
        setFailure(error instanceof Error ? error.message : 'Could not save item settings.')
        return false
      }
    }, intent)
  }
  const guard = useUnsavedClose({ dirty, onClose, onSave: saveDraft, savingDisabled: action.pending })
  const close = () => { if (!action.pending) guard.requestClose() }

  return <><Modal title="Item Settings" className="party-create-dialog party-settings-dialog" onClose={close}>
    <WorkspaceForm className="party-create-form" noValidate inert={action.pending} onSubmit={() => {
      void saveDraft().then(saved => { if (saved) onClose() })
    }}>
      <div className="party-dialog-layout">
        <nav className="party-section-nav" aria-label="Item settings sections">
          <Button type="button" aria-current={section === 'basic' ? 'step' : undefined} onClick={() => setSection('basic')}><Package size={20} />Basic Details</Button>
          <Button type="button" aria-current={section === 'custom' ? 'step' : undefined} onClick={() => setSection('custom')}><Server size={20} />Custom Field</Button>
        </nav>
        <div className="party-section-content"><fieldset disabled={!save} className="party-form-card inventory-settings-fields">
          {!live && <p className="text-ink-muted">Preview</p>}
          {live && !save && <p className="text-ink-muted">Only the business owner can change these settings.</p>}
          {failure && <p className="party-form-error" role="alert">{failure}</p>}
          {section === 'basic' ? <>
            <label>Stock Value Calculation <FormSelect value={draft.stockValuationMethod} onChange={event => change('stockValuationMethod', event.target.value as ItemSettingsValues['stockValuationMethod'])}>
              {ITEM_STOCK_VALUATION_METHODS.map(method => <option key={method} value={method}>{valuationLabels[method]}</option>)}
            </FormSelect></label>
            {basicOptions.map(([key, label, help]) => <div key={key}>
              <label><span>{label}{help && <small>{help}</small>}</span><FormInput type="checkbox" role="switch" checked={draft[key]} onChange={event => change(key, event.target.checked)} /></label>
              {key === 'expiryAlertEnabled' && <label>Expires <FormInput type="number" min={1} max={365} step={1} list={expiryOptions} aria-label="Expiry notice in days" value={expiryDays} onChange={event => setExpiryDays(event.target.value)} />
                <datalist id={expiryOptions}>{ITEM_EXPIRY_ALERT_PRESETS.map(days => <option key={days} value={days} />)}</datalist></label>}
              {key === 'serialTrackingEnabled' && <label>Custom Field <FormInput aria-label="Serial field label" maxLength={120} value={draft.serialFieldLabel} onChange={event => change('serialFieldLabel', event.target.value)} /></label>}
              {key === 'mrpEnabled' && draft.mrpEnabled && <label>Show Discount on MRP <FormInput type="checkbox" role="switch" checked={draft.showDiscountOnMrp} onChange={event => change('showDiscountOnMrp', event.target.checked)} /></label>}
            </div>)}
          </> : <>
            <h3>Add item custom fields</h3>
            <p className="party-custom-note"><Info size={15} aria-hidden="true" /> {invoiceSettingsHref || !live ? <>Manage invoice column visibility in
              <Link to={invoiceSettingsHref ?? '/app/settings/invoice'} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-primary-deep">
                Invoice Settings <ExternalLink size={12} aria-hidden="true" />
              </Link>
            </> : 'The Invoice Settings preview is available on web.'}
            </p>
            <p>Your Custom Fields</p>
            {ITEM_BUILT_IN_FIELDS.map(field => <FormInput key={field.key} aria-label={field.label} disabled value={field.label} />)}
            {draft.customFields.filter(field => !field.archived).map((field, index) => <div key={field.id} className="flex items-center gap-2">
              <FormInput className="min-w-0 flex-1" aria-label={`Custom field ${index + 1} name`} maxLength={120} value={field.name}
                onChange={event => change('customFields', draft.customFields.map(row => row.id === field.id ? { ...row, name: event.target.value } : row))} />
              <IconButton type="button" aria-label={`Remove custom field ${index + 1}`} onClick={() => {
                change('customFields', initial.customFields.some(row => row.id === field.id)
                  ? draft.customFields.map(row => row.id === field.id ? { ...row, archived: true } : row)
                  : draft.customFields.filter(row => row.id !== field.id))
              }}><Trash2 size={16} /></IconButton>
            </div>)}
            <Button type="button" className="party-add-shipping" disabled={draft.customFields.length >= 100}
              onClick={() => change('customFields', [...draft.customFields, { id: uuidv7(), name: '', archived: false }])}>+ Add New Field</Button>
          </>}
        </fieldset></div>
      </div>
      <footer className="party-dialog-footer party-settings-footer">
        <Button type="button" onClick={close}>Cancel</Button>
        <PendingButton type="submit" pending={action.pending} className="party-dialog-save" disabled={!save || !dirty}>Save</PendingButton>
      </footer>
    </WorkspaceForm>
  </Modal>{guard.confirmation}</>
}
