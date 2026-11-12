import { AsyncError, ItemReportByPartyView, PartyOutstandingView, SALES_INVOICES_PATH } from '@pos/ui'
import { Link, useSearchParams } from 'react-router-dom'
import { usePartyReportBackTo } from './usePartyReportBackTo'

export default function PartyReport() {
  const backTo = usePartyReportBackTo()
  const [params] = useSearchParams()
  const reportType = params.get('report_type')
  if (reportType === 'daybook' || reportType === 'bill wise profit') {
    return <SalesReportPending title={reportType === 'daybook' ? 'DayBook' : 'Bill Wise Profit'} />
  }
  if (params.get('report_type') === 'party wise outstanding') return <PartyOutstandingView backTo={backTo} />
  if (params.get('report_type') === 'item report by party') return <ItemReportByPartyView backTo={backTo} />
  if (['rate list', 'low stock summary', 'item sales summary', 'imei/serial no report', 'item batch report'].includes(params.get('report_type') ?? '')) {
    return <AsyncError title="This inventory report is still in development."><Link to="/app/home/items">Back to Inventory</Link></AsyncError>
  }
  return <section className="parties-page"><AsyncError title="Report not found."><Link to={backTo}>Back to Parties</Link></AsyncError></section>
}

export function SalesReportPending({ title }: { title: string }) {
  return <AsyncError title={title + ' is still in development.'}><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
}
