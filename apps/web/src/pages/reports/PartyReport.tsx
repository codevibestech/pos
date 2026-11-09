import { AsyncError, ItemReportByPartyView, PartyOutstandingView } from '@pos/ui'
import { Link, useSearchParams } from 'react-router-dom'
import { usePartyReportBackTo } from './usePartyReportBackTo'

export default function PartyReport() {
  const backTo = usePartyReportBackTo()
  const [params] = useSearchParams()
  if (params.get('report_type') === 'party wise outstanding') return <PartyOutstandingView backTo={backTo} />
  if (params.get('report_type') === 'item report by party') return <ItemReportByPartyView backTo={backTo} />
  if (['rate list', 'low stock summary', 'item sales summary', 'imei/serial no report', 'item batch report'].includes(params.get('report_type') ?? '')) {
    return <AsyncError title="This inventory report is still in development."><Link to="/app/home/items">Back to Inventory</Link></AsyncError>
  }
  return <section className="parties-page"><AsyncError title="Report not found."><Link to={backTo}>Back to Parties</Link></AsyncError></section>
}
