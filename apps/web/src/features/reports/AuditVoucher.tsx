import { lazy } from 'react'
import { AuditVoucherView } from '@pos/ui'
import { useLocation, useParams } from 'react-router-dom'

const SalesInvoiceDetail = lazy(() => import('../sales/SalesInvoiceDetail.tsx'))

export default function AuditVoucher() {
  const { activityId } = useParams()
  const { state } = useLocation()
  if (state?.salesInvoice === true) return <SalesInvoiceDetail auditInvoiceId={activityId} />
  return <AuditVoucherView />
}
