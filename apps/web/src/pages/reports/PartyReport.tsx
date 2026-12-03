import { AsyncError, PartyOutstandingView, SALES_INVOICES_PATH } from '@pos/ui'
import { InventoryReportPending } from '@pos/ui/inventory'
import { Link, useSearchParams } from 'react-router-dom'
import { PARTY_OUTSTANDING_REPORT_TYPE } from '../../config'
import LowStockSummary from './LowStockSummary'
import { usePartyReportBackTo } from './usePartyReportBackTo'

export default function PartyReport() {
  const backTo = usePartyReportBackTo()
  const [params] = useSearchParams()
  const reportType = params.get('report_type')
  if (reportType === 'daybook' || reportType === 'bill wise profit') {
    return <SalesReportPending title={reportType === 'daybook' ? 'DayBook' : 'Bill Wise Profit'} />
  }
  if (reportType === PARTY_OUTSTANDING_REPORT_TYPE) return <PartyOutstandingView backTo={backTo} />
  if (reportType === 'item report by party') return <section className="parties-page"><AsyncError title="Item Report By Party is still in development."><Link to={backTo}>Back to Parties</Link></AsyncError></section>
  if (reportType === 'low stock summary') return <LowStockSummary />
  if (['rate list', 'item sales summary', 'imei/serial no report', 'item batch report'].includes(reportType ?? '')) {
    return <InventoryReportPending backTo="/app/home/items" />
  }
  return <section className="parties-page"><AsyncError title="Report not found."><Link to={backTo}>Back to Parties</Link></AsyncError></section>
}

export function SalesReportPending({ title }: { title: string }) {
  return <AsyncError title={title + ' is still in development.'}><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
}
