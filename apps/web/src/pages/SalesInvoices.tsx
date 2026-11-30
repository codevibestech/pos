import { useCallback, useState } from 'react'
import type { TransactionsQuery } from '@pos/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AsyncError, ContentSkeleton, SalesInvoicesView } from '@pos/ui'
import { useAuth } from '../platform/AuthProvider'
import { readBusiness, sessionController } from '../platform/session'
import { financialInvalidationKeys } from '@pos/ui/query-policy'

export default function SalesInvoices() {
  const { context } = useAuth()
  if (!context?.businessId) return null
  return <SalesInvoiceList key={context.userId + ':' + context.businessId} userId={context.userId} businessId={context.businessId} canCancel={context.role === 'owner'} />
}

function SalesInvoiceList({ userId, businessId, canCancel }: { userId: string; businessId: string; canCancel: boolean }) {
  const cache = useQueryClient()
  const [range, setRange] = useState(() => {
    const end = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()) + 'T00:00:00Z')
    const start = new Date(end)
    start.setUTCDate(start.getUTCDate() - 364)
    return { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) }
  })
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState<Pick<TransactionsQuery, 'search' | 'status' | 'overdue' | 'sortBy' | 'sortDirection'>>({ sortBy: 'date', sortDirection: 'desc' })
  const onQueryChange = useCallback((next: typeof filters) => {
    setFilters(previous => {
      if (JSON.stringify(previous) === JSON.stringify(next)) return previous
      return next
    })
    setPage(1)
  }, [])
  const invoices = useQuery({
    queryKey: ['sales-invoices', userId, businessId, range, filters, page],
    queryFn: () => readBusiness({ userId, businessId }, api =>
      api.transactions.list({ kind: 'sale', ...range, ...filters, page, perPage: 25 })),
  })

  return <SalesInvoicesView data={invoices.data} page={page} onPage={setPage} range={range} onQueryChange={onQueryChange}
    onCancelInvoice={canCancel ? async (id, input) => {
      const result = await sessionController.withBusiness(userId, businessId, api => api.transactions.cancel(id, input))
      cache.setQueryData(['sales-invoice', userId, businessId, id], result)
      // Cancellation changes financial/stock reads in this business, not settings
      // or another tenant's caches. Keep the complete mutation response above.
      void Promise.all(financialInvalidationKeys(userId, businessId).map(queryKey => cache.invalidateQueries({ queryKey })))
    } : undefined}
    onRange={next => { setRange(next); setPage(1) }}
    status={invoices.isError || invoices.isPaused
      ? <AsyncError title="Could not load sales invoices." onRetry={() => { void invoices.refetch() }} />
      : invoices.isPending ? <ContentSkeleton label="Loading sales invoices" /> : undefined} />
}
