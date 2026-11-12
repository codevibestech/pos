import { AuditVoucherView } from '@pos/ui'
import { useLocation, useParams } from 'react-router-dom'
import SalesInvoiceDetail from '../SalesInvoiceDetail'

export default function AuditVoucher() {
  const { activityId } = useParams()
  const { state } = useLocation()
  if (state?.salesInvoice === true) return <SalesInvoiceDetail auditInvoiceId={activityId} />
  return <AuditVoucherView />
}
