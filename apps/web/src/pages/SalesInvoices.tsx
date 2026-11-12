import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AsyncError, ContentSkeleton, SalesInvoicesView } from '@pos/ui'
import { useAuth } from '../platform/AuthProvider'
import { sessionController } from '../platform/session'

export default function SalesInvoices() {
  const { context } = useAuth()
  if (!context?.businessId) return null
  return <SalesInvoiceList key={context.userId + ':' + context.businessId} userId={context.userId} businessId={context.businessId} />
}

function SalesInvoiceList({ userId, businessId }: { userId: string; businessId: string }) {
  const [range, setRange] = useState(() => {
    const end = new Date()
    const start = new Date(end)
    start.setUTCDate(start.getUTCDate() - 364)
    return { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) }
  })
  const [page, setPage] = useState(1)
  const invoices = useQuery({
    queryKey: ['sales-invoices', userId, businessId, range, page],
    queryFn: () => sessionController.withBusiness(userId, businessId, api =>
      api.transactions.list({ kind: 'sale', ...range, page, perPage: 25 })),
  })

  return <SalesInvoicesView data={invoices.data} page={page} onPage={setPage} range={range}
    onRange={next => { setRange(next); setPage(1) }}
    status={invoices.isError || invoices.isPaused
      ? <AsyncError title="Could not load sales invoices." onRetry={() => { void invoices.refetch() }} />
      : invoices.isPending ? <ContentSkeleton label="Loading sales invoices" /> : undefined} />
}
