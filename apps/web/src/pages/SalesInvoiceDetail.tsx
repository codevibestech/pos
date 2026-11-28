import { useQuery } from '@tanstack/react-query'
import { uuidSchema } from '@pos/contracts'
import { SalesInvoiceDetailView } from '@pos/ui'
import { useParams } from 'react-router-dom'
import { useAuth } from '../platform/AuthProvider'
import { readBusiness } from '../platform/session'

export default function SalesInvoiceDetail({ auditInvoiceId }: { auditInvoiceId?: string | undefined }) {
  const params = useParams()
  const invoiceId = auditInvoiceId ?? params.invoiceId ?? ''
  const { context, session } = useAuth()
  const userId = context?.userId
  const businessId = context?.businessId
  const liveId = uuidSchema.safeParse(invoiceId)
  const invoice = useQuery({
    queryKey: ['sales-invoice', userId, businessId, invoiceId],
    enabled: Boolean(userId && businessId && liveId.success),
    retry: false,
    queryFn: () => readBusiness({ userId: userId!, businessId: businessId! }, api => api.transactions.get(invoiceId)),
  })
  return <SalesInvoiceDetailView key={businessId + ':' + invoiceId} invoiceId={invoiceId}
    audit={auditInvoiceId !== undefined}
    businessName={session?.businesses.find(business => business.id === businessId)?.name ?? 'My Business'}
    data={invoice.data?.transaction.kind === 'sale' ? invoice.data : undefined}
    loading={liveId.success && invoice.isFetching}
    failed={invoice.isError || invoice.isPaused}
    onRetry={() => { void invoice.refetch() }} />
}
