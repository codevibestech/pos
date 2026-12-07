import { useLocation } from 'react-router-dom'
import { PARTIES_PATH } from '../../config.ts'

export function usePartyReportBackTo() {
  const location = useLocation()
  const from: unknown = location.state?.from
  return typeof from === 'string' && (from === PARTIES_PATH || from.startsWith(`${PARTIES_PATH}?`)) ? from : PARTIES_PATH
}
