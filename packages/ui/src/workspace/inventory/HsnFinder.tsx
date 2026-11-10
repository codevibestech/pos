import { useState } from 'react'
import { ReceiptText, Search } from 'lucide-react'
import { Drawer } from '../../components/Drawer.tsx'
import type { InventoryItem } from './InventoryIntegration.ts'

export function HsnFinder({ items, onSelect, onClose }: {
  items: readonly InventoryItem[]
  onSelect: (code: string) => void
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const results = query ? items.filter(item => item.hsn &&
    (item.hsn.toLowerCase().includes(query) || item.name.toLowerCase().includes(query))) : []
  return <Drawer open compact title="HSN Code" onClose={onClose}>
    <div className="flex min-h-full flex-col gap-3">
      <label className="flex h-9 shrink-0 items-center gap-2 rounded border border-border-strong px-2.5 text-ink-muted focus-within:border-primary-deep focus-within:ring-1 focus-within:ring-primary-deep">
        <Search size={15} className="shrink-0" aria-hidden="true" />
        <input autoFocus aria-label="Search by HSN Code or Item Name" placeholder="Search by HSN Code or Item Name"
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink-body outline-none focus:outline-none" value={search} onChange={event => setSearch(event.target.value)} />
      </label>
      {!results.length && <div className="grid flex-1 place-content-center justify-items-center gap-2 px-3 py-10 text-center text-ink-muted" role="status">
        <ReceiptText size={32} strokeWidth={1.5} aria-hidden="true" />
        <p className="text-sm">{query ? 'No matching saved HSN codes' : 'Search by HSN Code or Item Name'}</p>
        <small>Searches HSN codes saved on items in this business.</small>
      </div>}
      <ul className="divide-y divide-border">
        {results.map(item => <li key={item.id}>
          <button type="button" className="flex w-full items-center justify-between gap-3 px-2 py-2 text-left text-sm hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => { if (item.hsn) onSelect(item.hsn) }}>
            <span>{item.name}</span><strong>{item.hsn}</strong>
          </button>
        </li>)}
      </ul>
    </div>
  </Drawer>
}
