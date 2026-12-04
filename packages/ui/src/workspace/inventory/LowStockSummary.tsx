import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { createInventoryWorkspaceRequest, type InventoryWorkspaceTransport } from '@pos/api-client'
import { formatQty } from '@pos/domain'
import { Link } from 'react-router-dom'
import { AsyncError, TableSkeletonRows } from '../../components/AsyncState.tsx'
import { FormSelect } from '../../components/FormControls.tsx'
import { PagePagination } from '../../components/Pagination.tsx'
import { TableHeaderRow, WorkspaceTable } from '../../components/WorkspaceTable.tsx'
import { workspaceReadPolicy } from '../readPolicy.ts'
import { inventoryQueryKeys } from './InventoryIntegration.ts'

const columns = ['Item Name', 'Item Code', 'Stock QTY', 'Low Stock Threshold']

export function LowStockSummaryView({ userId, businessId, request, itemsHref }: {
  userId: string
  businessId: string
  request: InventoryWorkspaceTransport
  itemsHref: string
}) {
  const [page, setPage] = useState(1)
  const [categoryId, setCategoryId] = useState('')
  const keys = inventoryQueryKeys(userId, businessId)
  const call = createInventoryWorkspaceRequest((operation, args) =>
    request({ userId, businessId }, operation, args))
  const query = { lowStock: 'true', page, categoryId: categoryId || undefined } as const
  const report = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...keys.catalog, 'low-stock-summary', query],
    queryFn: () => call('searchItems', query),
  })
  const categories = useQuery({
    ...workspaceReadPolicy,
    queryKey: keys.categories,
    queryFn: async () => (await call('listCategories')).categories,
  })
  const data = report.data
  const loading = report.isPending && !report.isPaused

  return <section className="workspace-list-panel gap-3 p-3 text-xs" aria-labelledby="low-stock-summary-title">
    <WorkspaceHeader
      className="flex flex-wrap items-center gap-2"
      titleId="low-stock-summary-title"
      title="Low Stock Summary"
      titleClassName="text-[15px] font-semibold"
      leading={<WorkspaceBackButton
        className="inline-flex min-h-8 items-center gap-1 text-primary-deep"
        label="Back to Items"
        iconSize={16}
        to={itemsHref}
      >
        Back to Items
      </WorkspaceBackButton>}
    />
    <div className="flex flex-wrap items-center justify-between gap-2">
      <FormSelect aria-label="Filter by item category" className="h-8 max-w-full rounded border border-border px-2"
        value={categoryId} disabled={!categories.data} onChange={event => {
          setCategoryId(event.target.value)
          setPage(1)
        }}>
        <option value="">All Categories</option>
        {categories.data?.filter(category => !category.archived).map(category =>
          <option key={category.id} value={category.id}>{category.name}</option>)}
      </FormSelect>
      {data && <span role="status">{data.totalCount} {data.totalCount === 1 ? 'item' : 'items'}</span>}
    </div>
    {(categories.isError || categories.isPaused) && <AsyncError title="Could not load item categories."
      onRetry={() => { void categories.refetch() }} />}
    {(report.isError || report.isPaused) && <AsyncError title="Could not load low-stock items."
      onRetry={() => { void report.refetch() }} />}
    <WorkspaceTable label="Low-stock items" className="min-h-0 rounded-lg border border-border"
      tableClassName="w-full min-w-[480px] text-left [&_th]:sticky [&_th]:top-0 [&_th]:bg-surface-sunken [&_th]:px-3 [&_th]:py-2 [&_td]:border-t [&_td]:border-border [&_td]:px-3 [&_td]:py-2"
      header={<TableHeaderRow columns={columns} />} busy={report.isFetching}>
      {loading && <TableSkeletonRows columns={columns.length} />}
      {data?.items.map(item => <tr key={item.id}>
        <td><Link className="text-primary-deep underline" to={`${itemsHref}?item=${item.id}`}>{item.name}</Link></td>
        <td>{item.sku ?? '—'}</td>
        <td>{formatQty(item.stockQtyMilli)} {item.unit}</td>
        <td>{item.lowStockAtMilli === null ? '—' : `${formatQty(item.lowStockAtMilli)} ${item.unit}`}</td>
      </tr>)}
      {data?.items.length === 0 && <tr><td colSpan={columns.length}>
        {page === 1 ? 'No low-stock items match this filter.' : 'No low-stock items on this page.'}
      </td></tr>}
    </WorkspaceTable>
    <nav className="flex flex-wrap items-center justify-end gap-2" aria-label="Low-stock report pagination">
      <PagePagination page={page} onPageChange={setPage} pageInfo={data} maxPage={10000}
        pending={loading} status={`Page ${page}`} buttonClassName="min-h-8 rounded border border-border px-3" />
    </nav>
  </section>
}
