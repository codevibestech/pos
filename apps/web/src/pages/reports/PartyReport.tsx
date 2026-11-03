import { ItemReportByPartyView, PartyOutstandingView } from '@pos/ui'
import { Link, useSearchParams } from 'react-router-dom'
import { usePartyReportBackTo } from './usePartyReportBackTo'

export default function PartyReport() {
  const backTo = usePartyReportBackTo()
  const [params] = useSearchParams()
  if (params.get('report_type') === 'party wise outstanding') return <PartyOutstandingView backTo={backTo} />
  if (params.get('report_type') === 'item report by party') return <ItemReportByPartyView backTo={backTo} />
  return <section className="parties-page"><p className="p-6">This report is not available. <Link to={backTo}>Back to Parties</Link></p></section>
}
