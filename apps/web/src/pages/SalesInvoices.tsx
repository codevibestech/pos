import { useState } from 'react'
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
    const end = new Date()
    const start = new Date(end)
    start.setUTCDate(start.getUTCDate() - 364)
    return { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) }
  })
  const [page, setPage] = useState(1)
  const invoices = useQuery({
    queryKey: ['sales-invoices', userId, businessId, range, page],
    queryFn: () => readBusiness({ userId, businessId }, api =>
      api.transactions.list({ kind: 'sale', ...range, page, perPage: 25 })),
  })

  return <SalesInvoicesView data={invoices.data} page={page} onPage={setPage} range={range}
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
