import { Button } from "../../components/Button.tsx";
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AsyncError, ContentSkeleton } from '../../components/AsyncState.tsx'
import { PagePagination } from '../../components/Pagination.tsx'
import { workspaceReadPolicy } from '../readPolicy.ts'
import { useDebouncedItemSearch } from './useItemSearch.ts'
import { ReceiptText, Search } from 'lucide-react'
import { Drawer } from '../../components/Drawer.tsx'
import type { InventoryIntegration, InventoryItem } from './InventoryIntegration.ts'
import { FormInput } from '../../components/FormControls.tsx'

export function HsnFinder({ items, pagedCatalog, onSelect, onClose }: {
  items: readonly InventoryItem[]
  pagedCatalog?: InventoryIntegration["pagedCatalog"]
  onSelect: (code: string) => void
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const query = useDebouncedItemSearch(search.toLowerCase())
  const searchPage = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...(pagedCatalog?.key ?? ['preview-inventory']), 'hsn-finder', query, page],
    enabled: !!pagedCatalog && !!query,
    queryFn: () => pagedCatalog!.load({ search: query, page }),
  })
  const data = searchPage.data
  const loading = !!query && !!pagedCatalog && searchPage.isPending && !searchPage.isPaused
  const failed = !!query && !!pagedCatalog && (searchPage.isError || searchPage.isPaused)
  const rows = pagedCatalog ? data?.items ?? [] : items
  const results = query ? rows.filter(item => item.hsn &&
    (item.hsn.toLowerCase().includes(query) || item.name.toLowerCase().includes(query))) : []
  return <Drawer open compact title="HSN Code" onClose={onClose}>
    <div className="flex min-h-full flex-col gap-3">
      <label className="flex h-9 shrink-0 items-center gap-2 rounded border border-border-strong px-2.5 text-ink-muted focus-within:border-primary-deep focus-within:ring-1 focus-within:ring-primary-deep">
        <Search size={15} className="shrink-0" aria-hidden="true" />
        <FormInput autoFocus aria-label="Search by HSN Code or Item Name" placeholder="Search by HSN Code or Item Name"
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink-body outline-none focus:outline-none" value={search} maxLength={200} onChange={event => { setSearch(event.target.value); setPage(1) }} />
      </label>
      {failed && <AsyncError title="Could not load HSN codes." onRetry={() => { void searchPage.refetch() }} />}
      {loading && <ContentSkeleton label="Loading saved HSN codes" cards={1} />}
      {!loading && !failed && !results.length && <div className="grid flex-1 place-content-center justify-items-center gap-2 px-3 py-10 text-center text-ink-muted" role="status">
        <ReceiptText size={32} strokeWidth={1.5} aria-hidden="true" />
        <p className="text-sm">{query ? 'No matching saved HSN codes on this page' : 'Search by HSN Code or Item Name'}</p>
        <small>Searches HSN codes saved on items in this business.</small>
      </div>}
      <ul className="divide-y divide-border">
        {results.map(item => <li key={item.id}>
          <Button type="button" className="flex w-full items-center justify-between gap-3 px-2 py-2 text-left text-sm hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => { if (item.hsn) onSelect(item.hsn) }}>
            <span>{item.name}</span><strong>{item.hsn}</strong>
          </Button>
        </li>)}
      </ul>
      {pagedCatalog && data && (page > 1 || data.totalCount > data.perPage) && <div className="inventory-toolbar" aria-label="HSN result pages">
        <PagePagination page={page} pageInfo={data} maxPage={10000} onPageChange={setPage} status={`Page ${page}`} />
      </div>}
    </div>
  </Drawer>
}
