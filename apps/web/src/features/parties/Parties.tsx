import { PartiesView } from '@pos/ui'
import { PARTIES_PATH, PARTY_REPORT_PATHS } from '../../config.ts'
import { useLocation, useNavigate } from 'react-router-dom'

export default function Parties() {
  const navigate = useNavigate()
  const location = useLocation()
  return <PartiesView basePath={PARTIES_PATH} onOpenParty={(id) => { void navigate(`${PARTIES_PATH}/${encodeURIComponent(id)}${location.search}`) }} onOpenReport={(report) => { void navigate(PARTY_REPORT_PATHS[report], { state: { from: PARTIES_PATH + location.search } }) }} />
}
