import { AgeingReportView } from '@pos/ui'
import { usePartyReportBackTo } from './usePartyReportBackTo.ts'

export default function AgeingReport() {
  return <AgeingReportView backTo={usePartyReportBackTo()} />
}
