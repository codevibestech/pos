import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, ArrowUpDown, Download, Plus, Search, Users, Wallet, X } from 'lucide-react'
import { Drawer } from '../components/Drawer.tsx'
import { useLocation, useNavigate } from 'react-router-dom'
import type { PartyRow } from './types.ts'
import { useWorkspaceUI } from './useWorkspaceUI.ts'
import { useUIAction } from '../hooks/useUIAction.ts'

const control = 'rounded-lg border border-border-strong bg-surface px-3 py-2.5 text-[13px] text-ink-body outline-none transition focus-visible:ring-2 focus-visible:ring-primary hover:border-border-heavy'

export default function PartiesView() {
  const navigate = useNavigate()
  const { parties, partySummary, exportParties, preview } = useWorkspaceUI()
  const action = useUIAction()
  const location = useLocation()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [filter, setFilter] = useState('all')
  const [descending, setDescending] = useState(false)
  const [selected, setSelected] = useState<PartyRow | null>(null)
  const creating = location.pathname.endsWith('/new')
  const rows = useMemo(() => parties.filter((party) =>
    `${party.name} ${party.phone}`.toLowerCase().includes(query.trim().toLowerCase()) &&
    (category === 'all' || party.category === category) &&
    (filter === 'all' || party.direction === filter),
  ).sort((a, b) => a.name.localeCompare(b.name) * (descending ? -1 : 1)), [parties, query, category, filter, descending])


  return (
    <section className="m-2 ml-0 flex min-h-[calc(100dvh-1rem)] flex-col rounded-2xl border border-border bg-surface p-5 text-ink-body shadow-sm lg:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><h1 className="font-display text-xl font-semibold text-ink">Parties</h1>{preview && <span className="rounded-md bg-warning-bg px-2 py-1 text-[10px] font-semibold text-warning-text">Demo data</span>}</div>
        <button onClick={() => void action.run(() => exportParties(rows))} disabled={action.pending} className={`${control} flex cursor-pointer items-center gap-2`}><Download className="size-4" />Export report</button>
      </header>

      <div className="mt-7 grid gap-3 sm:grid-cols-3">
        {[
          { key: 'all', label: 'All Parties', value: partySummary.count, icon: Users, color: 'text-primary-deep' },
          { key: 'collect', label: 'To Collect', value: partySummary.collect, icon: ArrowDownLeft, color: 'text-primary-deep' },
          { key: 'pay', label: 'To Pay', value: partySummary.pay, icon: ArrowUpRight, color: 'text-danger' },
        ].map(({ key, label, value, icon: Icon, color }) => (
          <button key={key} onClick={() => setFilter(key)} aria-pressed={filter === key} className={`cursor-pointer rounded-xl border p-4 text-left transition focus-visible:outline-2 focus-visible:outline-primary ${filter === key ? 'border-primary bg-primary-tint' : 'border-border-strong hover:bg-surface-alt'}`}>
            <span className={`flex items-center gap-2 text-[13px] ${color}`}><Icon className="size-4" />{label}</span>
            <span className="mt-2 block text-2xl font-medium tabular-nums text-ink">{value}</span>
          </button>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <label className={`${control} flex items-center gap-2 focus-within:ring-2 focus-within:ring-primary`}><Search className="size-4 text-ink-muted" /><input aria-label="Search parties by name or mobile" placeholder="Search name or mobile" value={query} onChange={(e) => setQuery(e.target.value)} className="w-44 bg-transparent outline-none placeholder:text-ink-faint" />{query && <button aria-label="Clear search" onClick={() => setQuery('')}><X className="size-3.5" /></button>}</label>
        <select aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)} className={control}><option value="all">All categories</option><option>Retail</option><option>Wholesale</option></select>
        <button onClick={() => navigate('/app/parties/new')} className="ml-auto flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"><Plus className="size-4" />Create Party</button>
      </div>

      <div className="mt-4 overflow-auto rounded-xl border border-border-strong">
        <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
          <thead className="bg-surface-sunken text-ink"><tr>
            <th scope="col" aria-sort={descending ? 'descending' : 'ascending'} className="w-[27%] px-4 py-3 font-medium"><button onClick={() => setDescending(!descending)} className="flex cursor-pointer items-center gap-2">Party Name<ArrowUpDown className="size-3.5" /></button></th>
            {['Category', 'Mobile Number', 'Party Type', 'Balance'].map((label) => <th scope="col" key={label} className="border-l border-border-strong px-4 py-3 font-medium">{label}</th>)}
          </tr></thead>
          <tbody>{rows.map((party) => <tr key={party.id} className="border-t border-border transition hover:bg-primary-tint-weak">
            <td className="px-4 py-5"><button onClick={() => setSelected(party)} className="cursor-pointer text-left font-medium text-ink hover:text-primary-deep hover:underline">{party.name}</button></td>
            <td className="border-l border-border px-4 py-5 text-ink-muted">{party.category}</td>
            <td className="border-l border-border px-4 py-5 tabular-nums">{party.phone}</td>
            <td className="border-l border-border px-4 py-5">{party.type}</td>
            <td className="border-l border-border px-4 py-5"><span className="flex items-center gap-1.5 tabular-nums">{party.direction !== 'settled' && (party.direction === 'collect' ? <ArrowDownLeft aria-label="To collect" className="size-4 text-primary" /> : <ArrowUpRight aria-label="To pay" className="size-4 text-danger" />)}₹ {party.displayBalance}</span></td>
          </tr>)}{rows.length === 0 && <tr><td colSpan={5} className="py-16 text-center"><Users className="mx-auto mb-3 size-8 text-ink-faint" /><p className="font-medium text-ink">No parties found</p><p className="mt-1 text-ink-muted">Try another name, mobile number or filter.</p></td></tr>}</tbody>
        </table>
      </div>
      <footer className="mt-4 flex flex-wrap justify-between gap-2 text-xs text-ink-muted"><span>Showing {rows.length} of {parties.length} parties</span>{preview && <span>Sample balances · Backend connection pending</span>}</footer>
      <Drawer open={selected !== null || creating} onClose={() => { setSelected(null); if (creating) navigate('/app/parties') }} title={creating ? 'Create Party' : selected?.name ?? 'Party details'}>
        {creating ? <div className="space-y-4 text-sm text-ink-body"><p>Party creation will be connected in the next step. This preview uses sample data.</p><button onClick={() => navigate('/app/parties')} className={control}>Back to parties</button></div> : selected && <dl className="space-y-5 text-sm">{[['Mobile number', selected.phone], ['Category', selected.category], ['Party type', selected.type], ['Balance', `₹ ${selected.displayBalance}`], ['Balance status', selected.direction === 'collect' ? 'To collect' : selected.direction === 'pay' ? 'To pay' : 'Settled']].map(([label, value]) => <div key={label}><dt className="text-xs text-ink-muted">{label}</dt><dd className="mt-1 font-medium text-ink">{value}</dd></div>)}{preview && <p className="flex items-center gap-2 text-xs text-ink-muted"><Wallet className="size-4" />Demo party · Sample balance</p>}</dl>}
      </Drawer>
    </section>
  )
}
