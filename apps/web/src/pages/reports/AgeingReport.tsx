import { AgeingReportView } from '@pos/ui'
import { usePartyReportBackTo } from './usePartyReportBackTo'

export default function AgeingReport() {
  return <AgeingReportView backTo={usePartyReportBackTo()} />
}
