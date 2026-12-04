import { Button, IconButton } from "../../components/Button.tsx";
import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Download, Info, Minus, Plus, Printer, RotateCw, Settings, Trash2 } from 'lucide-react'
import { BARCODE_PRINT_JOB_LIMIT, barcodePrintLayout, barcodeCodeSchema, type BarcodePrintSettings } from '@pos/contracts'
import { formatINR, formatQty } from '@pos/domain'
import { generateItemBarcodeCode } from './barcodeCode.ts'
import { barcodePattern } from '../../components/BarcodeGraphic.tsx'
import { BarcodeLabel, barcodeFitsLabel } from '../../components/BarcodeLabel.tsx'
import { LeavePageConfirmation } from '../../components/LeavePageConfirmation.tsx'
import { SearchSelect } from '../../components/SearchSelect.tsx'
import { PendingButton } from '../../components/AsyncState.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import type { InventoryItem } from './InventoryIntegration.ts'
import './barcode-printing.css'
import { FormInput } from '../../components/FormControls.tsx'

type PrintableItem = Pick<InventoryItem, 'id' | 'name' | 'sku' | 'salePricePaise' | 'purchasePricePaise' | 'stockQtyMilli' | 'unit' | 'tracking' | 'customFields'>
type QueueItem = { item: PrintableItem; count: number; code: string; draftCode: string }

function queueItem(item: PrintableItem): QueueItem {
  const code = item.sku ?? ''
  return { item, count: 1, code, draftCode: code }
}

export function BarcodePrintingView({ items, initialIds, businessName, backPath, settings, onPrint }: {
  items: readonly PrintableItem[]
  initialIds: readonly string[]
  businessName: string
  backPath: string
  settings: BarcodePrintSettings
  onPrint: (entries: readonly { label: HTMLElement; count: number }[], settings: BarcodePrintSettings) => Promise<void>
}) {
  const [queue, setQueue] = useState(() => items.filter(item => initialIds.includes(item.id)).sort((a, b) =>
    initialIds.indexOf(a.id) - initialIds.indexOf(b.id)).map(queueItem))
  const [selectedId, setSelectedId] = useState(queue[0]?.item.id)
  const [codeError, setCodeError] = useState('')
  const templates = useRef<HTMLDivElement>(null)
  const action = useUIAction()
  const selected = queue.find(entry => entry.item.id === selectedId) ?? queue[0]
  const total = queue.reduce((sum, entry) => sum + entry.count, 0)
  const { width, height, label, columns, rows } = barcodePrintLayout(settings)
  const unprintable = queue.find(entry => !barcodeFitsLabel(barcodePattern(entry.code), label.width))
  const ready = total > 0 && !unprintable && queue.every(entry => entry.code === entry.draftCode.trim())
  const capacity = settings.printer === 'a4' ? `${columns * rows} labels/sheet` : `${columns} labels/row`
  const labelSize = `${label.width} × ${label.height} mm (${capacity})`
  const change = (id: string, changes: Partial<Omit<QueueItem, 'item'>>) =>
    setQueue(current => current.map(entry => entry.item.id === id ? { ...entry, ...changes } : entry))
  const select = (id: string) => { setSelectedId(id); setCodeError('') }
  const print = () => {
    if (!ready || !templates.current) return
    const children = Array.from(templates.current.children)
    const entries = queue.map((entry, index) => ({ label: children[index], count: entry.count }))
    if (entries.every((entry): entry is { label: HTMLElement; count: number } => entry.label instanceof HTMLElement)) {
      void action.run(() => onPrint(entries, settings))
    }
  }
  const queued = new Set(queue.map(entry => entry.item.id))
  const available = items.filter(item => !queued.has(item.id)).map(item => ({
    id: item.id,
    label: item.name,
    searchText: [item.name, item.sku].filter(Boolean).join(' '),
    content: <span className="barcode-item-option">
      <span><strong>{item.name}</strong>{item.tracking.mode === 'serial' && <small>Serialised</small>}</span>
      <span>{formatINR(item.salePricePaise)}</span>
      <span>Stock: {formatQty(item.stockQtyMilli)} {item.unit} · PP: {formatINR(item.purchasePricePaise)}</span>
      <span>/ {item.unit}</span>
    </span>,
  }))

  return <section className="barcode-job" aria-labelledby="barcode-job-title">
    <aside className="barcode-job-queue" aria-label="Print list">
      <fieldset disabled={total >= BARCODE_PRINT_JOB_LIMIT || action.pending}>
        <SearchSelect label="Add Item" hideLabel placeholder="Search items" clearOnSearch={false} menuHeight={300}
          options={available} value="" onChange={id => {
            const item = items.find(row => row.id === id)
            if (!item || queued.has(id) || total >= BARCODE_PRINT_JOB_LIMIT || action.pending) return
            setQueue(current => [...current, queueItem(item)])
            select(id)
          }} />
      </fieldset>
      <div className="barcode-job-queue-heading"><h2>Print List</h2><span>{queue.length} {queue.length === 1 ? 'item' : 'items'}</span></div>
      <ul>{queue.map(entry => <li key={entry.item.id}>
        <Button type="button" aria-pressed={selected?.item.id === entry.item.id} onClick={() => select(entry.item.id)}>
          <strong>{entry.item.name}</strong><span>{entry.code || 'No item code'} <b>×{entry.count}</b></span>
        </Button>
        <IconButton type="button" aria-label={`Remove ${entry.item.name} from print list`} title="Remove from print list"
          disabled={action.pending} onClick={() => { setQueue(current => current.filter(row => row.item.id !== entry.item.id)); setCodeError('') }}>
          <Trash2 size={15} />
        </IconButton>
      </li>)}</ul>
    </aside>
    <div className="barcode-job-main">
      <WorkspaceHeader
        className="barcode-job-header"
        titleId="barcode-job-title"
        title="Barcode Printing"
        groupHeading
        leading={<WorkspaceBackButton label="Back to Inventory" title="Back to Inventory" iconSize={17} to={backPath} />}
        groupActions
        actions={<>
          <Link to="/app/settings/print-settings?tab=barcode"><Settings size={15} /> Full Settings</Link>
          <Button type="button" onClick={print} disabled={!ready || action.pending} title="Choose Save as PDF in the browser print dialog"><Download size={15} /> Save as PDF</Button>
          <PendingButton type="button" className="barcode-job-print" onClick={print} pending={action.pending} disabled={!ready}><Printer size={15} /> Print ({total})</PendingButton>
        </>}
      />
      <div className="barcode-job-scroll">
        {selected ? <div className="barcode-job-editor">
          <div className="barcode-job-preview"><BarcodeLabel businessName={businessName} name={selected.item.name} code={selected.code} sale={selected.item.salePricePaise}
            settings={settings} customFields={selected.item.customFields} /></div>
          <p className="barcode-job-paper"><Info size={16} /> <span>Use the page size <strong>{settings.printer === 'a4' ? 'A4' : `${width} × ${height} mm`}</strong> at 100% scale. Turn off headers and footers.</span></p>
          <WorkspaceForm className="barcode-job-fields" noValidate onSubmit={() => {
            const parsed = barcodeCodeSchema.safeParse(selected.draftCode.trim())
            if (!parsed.success) { setCodeError('Enter a printable item code before applying.'); return }
            change(selected.item.id, { code: parsed.data, draftCode: parsed.data })
            setCodeError('')
          }}>
            <div className="barcode-job-count">
              <span>Number of Labels</span>
              <div role="group" aria-label="Number of Labels">
                <IconButton type="button" aria-label="Decrease number of labels" title="Decrease number of labels" disabled={selected.count <= 1 || action.pending}
                  onClick={() => change(selected.item.id, { count: selected.count - 1 })}><Minus size={14} /></IconButton>
                <output aria-live="polite">{selected.count}</output>
                <IconButton type="button" aria-label="Increase number of labels" title="Increase number of labels" disabled={total >= BARCODE_PRINT_JOB_LIMIT || action.pending}
                  onClick={() => change(selected.item.id, { count: selected.count + 1 })}><Plus size={14} /></IconButton>
              </div>
            </div>
            <div className="barcode-job-code">
              <label htmlFor="barcode-job-code">Item Code</label>
              <Button type="button" disabled={action.pending} onClick={() => {
                change(selected.item.id, { draftCode: generateItemBarcodeCode() })
                setCodeError('')
              }}><RotateCw size={14} /> Generate Code</Button>
              <div>
                <FormInput id="barcode-job-code" value={selected.draftCode} maxLength={100} disabled={action.pending}
                  aria-invalid={Boolean(codeError)} aria-describedby={codeError ? 'barcode-job-code-error' : undefined}
                  onChange={event => { change(selected.item.id, { draftCode: event.target.value }); setCodeError('') }} />
                <IconButton type="submit" title="Apply item code to this print job" aria-label="Apply item code to this print job"
                  disabled={selected.code === selected.draftCode.trim() || action.pending}><Check size={16} /></IconButton>
              </div>
              {codeError && <p id="barcode-job-code-error" role="alert">{codeError}</p>}
              <small>Code changes apply to this print job only.</small>
              {unprintable && <small>{barcodeCodeSchema.safeParse(unprintable.code).success
                ? `The item code for ${unprintable.item.name} is too long for this label size.`
                : `Apply a valid item code for ${unprintable.item.name} to enable printing.`}</small>}
            </div>
          </WorkspaceForm>
        </div> : <p className="barcode-job-empty">Add an item to preview and print its barcode.</p>}
      </div>
      <footer className="barcode-job-footer"><span>Label Size: {labelSize}</span><span>Total labels: {total}</span></footer>
    </div>
    <div hidden ref={templates}>{queue.map(entry => <BarcodeLabel key={entry.item.id} businessName={businessName} name={entry.item.name} code={entry.code} sale={entry.item.salePricePaise}
      settings={settings} customFields={entry.item.customFields} />)}</div>
    <LeavePageConfirmation active={queue.length > 0} title="Are you sure you want to leave this page?" description={queue.length
      ? 'Leaving will discard the current print queue and any label changes.'
      : 'Do you want to leave Barcode Printing?'} />
  </section>
}
