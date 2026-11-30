import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { uuidSchema } from '@pos/contracts'
import { AsyncError, SalesInvoiceDetailView } from '@pos/ui'
import { financialInvalidationKeys } from '@pos/ui/query-policy'
import { useParams } from 'react-router-dom'
import { useAuth } from '../platform/AuthProvider'
import { readBusiness, sessionController } from '../platform/session'
import { definitiveInvoiceRejection, readPaymentAttempt, writePaymentAttempt, withInvoiceAttemptLock } from '../platform/invoiceRecovery'

export default function SalesInvoiceDetail({ auditInvoiceId }: { auditInvoiceId?: string | undefined }) {
  const params = useParams()
  const invoiceId = auditInvoiceId ?? params.invoiceId ?? ''
  const { context, session } = useAuth()
  const userId = context?.userId
  const businessId = context?.businessId
  const cache = useQueryClient()
  const [recoveryFailure, setRecoveryFailure] = useState('')
  let initialAttempt
  let recoveryReadFailure = ''
  try { if (userId && businessId && uuidSchema.safeParse(invoiceId).success) initialAttempt = readPaymentAttempt(userId, businessId, invoiceId) }
  catch (failure) { recoveryReadFailure = failure instanceof Error ? failure.message : 'Payment recovery storage unavailable.' }
  const liveId = uuidSchema.safeParse(invoiceId)
  const invoice = useQuery({
    queryKey: ['sales-invoice', userId, businessId, invoiceId],
    enabled: Boolean(userId && businessId && liveId.success),
    retry: false,
    queryFn: () => readBusiness({ userId: userId!, businessId: businessId! }, api => api.transactions.get(invoiceId)),
  })
  if (recoveryFailure || recoveryReadFailure) return <AsyncError title={recoveryFailure || recoveryReadFailure} />
  return <SalesInvoiceDetailView key={businessId + ':' + invoiceId} invoiceId={invoiceId}
    paymentActions={context?.role === 'owner' && userId && businessId && invoice.data ? {
      scope: userId + ':' + businessId, partyId: invoice.data.transaction.partyId, invoiceId, initialAttempt,
      loadAccounts: () => readBusiness({ userId, businessId }, async api => (await api.bankAccounts.list()).bankAccounts),
      save: input => withInvoiceAttemptLock(userId, businessId, async () => {
        const previous = readPaymentAttempt(userId, businessId, invoiceId)
        try { writePaymentAttempt(userId, businessId, invoiceId, input) } catch (failure) { setRecoveryFailure(failure instanceof Error ? failure.message : 'Payment recovery storage unavailable.'); throw failure }
        try {
          await sessionController.withBusiness(userId, businessId, api => api.transactions.createPayment(input))
          writePaymentAttempt(userId, businessId, invoiceId, null)
          await cache.invalidateQueries({ queryKey: ['sales-invoice', userId, businessId, invoiceId] })
          void Promise.all(financialInvalidationKeys(userId, businessId).map(queryKey => cache.invalidateQueries({ queryKey })))
        } catch (failure) { if (!previous && definitiveInvoiceRejection(failure)) writePaymentAttempt(userId, businessId, invoiceId, null); throw failure }
      }),
    } : undefined}
    audit={auditInvoiceId !== undefined}
    businessName={session?.businesses.find(business => business.id === businessId)?.name ?? 'My Business'}
    data={invoice.data?.transaction.kind === 'sale' ? invoice.data : undefined}
    loading={liveId.success && invoice.isFetching}
    failed={invoice.isError || invoice.isPaused}
    onRetry={() => { void invoice.refetch() }} />
}
