import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { PURCHASE_INVOICES_PATH, uuidSchema } from '@pos/contracts'
import { AsyncError, SalesInvoiceDetailView } from '@pos/ui'
import { financialInvalidationKeys } from '@pos/ui/query-policy'
import { useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider.tsx'
import { readBusiness, sessionController } from '../auth/session.ts'
import { definitiveInvoiceRejection, readPaymentAttempt, writePaymentAttempt, withInvoiceAttemptLock } from './invoiceRecovery.ts'

export default function SalesInvoiceDetail({ auditInvoiceId, kind = 'sale', audit = false }: { auditInvoiceId?: string | undefined; kind?: 'sale' | 'purchase'; audit?: boolean }) {
  const purchase = kind === 'purchase'
  const paymentKind = purchase ? 'payment-out' : 'payment-in'
  const params = useParams()
  const invoiceId = auditInvoiceId ?? params.invoiceId ?? ''
  const { context, session } = useAuth()
  const userId = context?.userId
  const businessId = context?.businessId
  const cache = useQueryClient()
  const [recoveryFailure, setRecoveryFailure] = useState('')
  let initialAttempt
  let recoveryReadFailure = ''
  try { if (userId && businessId && uuidSchema.safeParse(invoiceId).success) initialAttempt = readPaymentAttempt(userId, businessId, invoiceId, paymentKind) }
  catch (failure) { recoveryReadFailure = failure instanceof Error ? failure.message : 'Payment recovery storage unavailable.' }
  const liveId = uuidSchema.safeParse(invoiceId)
  const invoice = useQuery({
    queryKey: ['sales-invoice', userId, businessId, invoiceId],
    enabled: Boolean(userId && businessId && liveId.success),
    retry: false,
    ...(purchase ? { staleTime: 0 } : {}),
    queryFn: () => readBusiness({ userId: userId!, businessId: businessId! }, api => api.transactions.get(invoiceId)),
  })
  if (recoveryFailure || recoveryReadFailure) return <AsyncError title={recoveryFailure || recoveryReadFailure} />
  const canWrite = context?.role === 'owner' && userId && businessId && invoice.data?.transaction.kind === kind
  return <SalesInvoiceDetailView purchase={purchase} {...(purchase ? {
    documentLabel: 'Purchase Invoice',
    backTo: audit ? { to: PURCHASE_INVOICES_PATH + '/view/' + invoiceId, label: 'Back to purchase invoice' }
      : { to: PURCHASE_INVOICES_PATH, label: 'Back to Purchase Invoices' },
    onCancelInvoice: canWrite ? async (id, input) => {
      await sessionController.withBusiness(userId, businessId, api => api.transactions.cancel(id, input))
      await Promise.all(financialInvalidationKeys(userId, businessId).map(queryKey => cache.invalidateQueries({ queryKey })))
    } : undefined,
  } : {})} key={businessId + ':' + invoiceId} invoiceId={invoiceId}
    paymentActions={canWrite && invoice.data ? {
      scope: userId + ':' + businessId, partyId: invoice.data.transaction.partyId, invoiceId, initialAttempt,
      loadAccounts: () => readBusiness({ userId, businessId }, async api => (await api.bankAccounts.list()).bankAccounts),
      save: input => withInvoiceAttemptLock(userId, businessId, async () => {
        const previous = readPaymentAttempt(userId, businessId, invoiceId, paymentKind)
        try { writePaymentAttempt(userId, businessId, invoiceId, input) } catch (failure) { setRecoveryFailure(failure instanceof Error ? failure.message : 'Payment recovery storage unavailable.'); throw failure }
        try {
          await sessionController.withBusiness(userId, businessId, api => api.transactions.createPayment(input))
          writePaymentAttempt(userId, businessId, invoiceId, null)
          await cache.invalidateQueries({ queryKey: ['sales-invoice', userId, businessId, invoiceId] })
          void Promise.all(financialInvalidationKeys(userId, businessId).map(queryKey => cache.invalidateQueries({ queryKey })))
        } catch (failure) { if (!previous && definitiveInvoiceRejection(failure)) writePaymentAttempt(userId, businessId, invoiceId, null); throw failure }
      }),
    } : undefined}
    audit={audit || auditInvoiceId !== undefined}
    businessName={session?.businesses.find(business => business.id === businessId)?.name ?? 'My Business'}
    data={invoice.data?.transaction.kind === kind ? invoice.data : undefined}
    loading={liveId.success && invoice.isFetching}
    failed={invoice.isError || invoice.isPaused}
    onRetry={() => { void invoice.refetch() }} />
}
