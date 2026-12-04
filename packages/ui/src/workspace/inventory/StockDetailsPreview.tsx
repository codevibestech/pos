import { WorkspaceDetailCard } from '../../components/WorkspaceDetailCard.tsx'
import { Button } from "../../components/Button.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { formatQty } from '@pos/domain'
import { FormSelect } from '../../components/FormControls.tsx'

export type StockMovementPreview = { date: string; type: string; quantity: number; closing: number | null; batch?: string }

export function InventoryReportToolbar({ days, onChange, hint }: {
  days: string
  onChange: (days: string) => void
  hint: string
}) {
  return <header>
      <FormSelect aria-label="Report date range" value={days} onChange={event => onChange(event.target.value)}>
        <option value="30">Last 30 Days</option><option value="90">Last 90 Days</option><option value="365">Last 365 Days</option><option value="all">All Dates</option>
      </FormSelect>
      <div className="inventory-actions">
        <Button type="button" className="workspace-record-button" disabled><Download size={15} /> Download</Button>
        <Button type="button" className="workspace-record-button" disabled><Printer size={15} /> Print PDF</Button>
      </div>
      <small className="text-ink-muted">{hint}</small>
    </header>
}

export function stockReportCutoff(days: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })
    .format(new Date(Date.now() - (Number(days) - 1) * 86_400_000))
}

export function StockDetailsPreview({ movements, unit, batched, live = false }: {
  live?: boolean
  movements: readonly StockMovementPreview[]
  unit: string
  batched: boolean
}) {
  const [days, setDays] = useState('365')
  const cutoff = days === 'all' ? '' : stockReportCutoff(days)
  const visible = movements.filter(row => days === 'all' || row.date >= cutoff)

  return <WorkspaceDetailCard className="inventory-tracking">
    <InventoryReportToolbar days={days} onChange={setDays} hint={live ? "Date filter applies to this page of movements. Downloads and printing are unavailable." : "Preview movements from this session. Downloads and printing are unavailable."} />
    <div className="inventory-table-wrap">
      <WorkspaceTable
        embedded
        header={<tr><th scope="col">Date</th><th scope="col">Transaction Type</th><th scope="col">Quantity</th><th scope="col">Invoice Number</th>{batched && <th scope="col">Batch Number</th>}<th scope="col">Closing Stock</th></tr>}
      >
        {visible.map((row, index) => <tr key={index}><td>{row.date}</td><td>{row.type}</td><td>{formatQty(row.quantity)} {unit}</td><td>—</td>{batched && <td>{row.batch ?? '—'}</td>}<td>{row.closing === null ? '—' : `${formatQty(row.closing)} ${unit}`}</td></tr>)}
        {!visible.length && <tr><td colSpan={batched ? 6 : 5}>No stock movements in this date range.</td></tr>}
      </WorkspaceTable>
    </div>
  </WorkspaceDetailCard>
}
