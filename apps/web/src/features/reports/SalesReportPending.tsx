import { AsyncError, SALES_INVOICES_PATH } from '@pos/ui'
import { Link } from 'react-router-dom'

export default function SalesReportPending({ title }: { title: string }) {
  return <AsyncError title={title + ' is still in development.'}><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
}
