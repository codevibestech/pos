import { useCallback, useState } from 'react'
import type { TransactionsQuery } from '@pos/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AsyncError, ContentSkeleton, SalesInvoicesView } from '@pos/ui'
import { useAuth } from '../auth/AuthProvider.tsx'
import { readBusiness, sessionController } from '../auth/session.ts'
import { financialInvalidationKeys } from '@pos/ui/query-policy'

type SalesFilters = Pick<TransactionsQuery, 'search' | 'status' | 'overdue' | 'sortBy' | 'sortDirection'>
type SalesRange = Parameters<typeof SalesInvoicesView>[0]['range']

function initialListing() {
  const end = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()) + 'T00:00:00Z')
  const start = new Date(end)
  start.setUTCDate(start.getUTCDate() - 364)
  const range = { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) }
  const filters: SalesFilters = { sortBy: 'date', sortDirection: 'desc' }
  return { range, filters, page: 1 }
}

export default function SalesInvoices() {
  const { context } = useAuth()
  if (!context?.businessId) return null
  return <SalesInvoiceList key={context.userId + ':' + context.businessId} userId={context.userId} businessId={context.businessId} canCancel={context.role === 'owner'} />
}

function SalesInvoiceList({ userId, businessId, canCancel }: { userId: string; businessId: string; canCancel: boolean }) {
  const cache = useQueryClient()
  const [{ range, filters, page }, setListing] = useState(initialListing)
  const changeFilters = useCallback((next: SalesFilters) => {
    setListing(previous => {
      const { search, status, overdue, sortBy, sortDirection } = previous.filters
      const unchanged = search === next.search && status === next.status && overdue === next.overdue &&
        sortBy === next.sortBy && sortDirection === next.sortDirection
      return unchanged ? previous : { ...previous, filters: next, page: 1 }
    })
  }, [])
  const changeRange = useCallback((next: SalesRange) => {
    setListing(previous => ({ ...previous, range: next, page: 1 }))
  }, [])
  const changePage = useCallback((next: number) => {
    setListing(previous => ({ ...previous, page: next }))
  }, [])
  const invoices = useQuery({
    queryKey: ['sales-invoices', userId, businessId, range, filters, page],
    queryFn: () => readBusiness({ userId, businessId }, api =>
      api.transactions.list({ kind: 'sale', ...range, ...filters, page, perPage: 25 })),
  })

  return <SalesInvoicesView data={invoices.data} page={page} onPage={changePage} range={range} onQueryChange={changeFilters}
    onCancelInvoice={canCancel ? async (id, input) => {
      const result = await sessionController.withBusiness(userId, businessId, api => api.transactions.cancel(id, input))
      cache.setQueryData(['sales-invoice', userId, businessId, id], result)
      // Cancellation changes financial/stock reads in this business, not settings
      // or another tenant's caches. Keep the complete mutation response above.
      void Promise.all(financialInvalidationKeys(userId, businessId).map(queryKey => cache.invalidateQueries({ queryKey })))
    } : undefined}
    onRange={changeRange}
    status={invoices.isError || invoices.isPaused
      ? <AsyncError title="Could not load sales invoices." onRetry={() => { void invoices.refetch() }} />
      : invoices.isPending ? <ContentSkeleton label="Loading sales invoices" /> : undefined} />
}
