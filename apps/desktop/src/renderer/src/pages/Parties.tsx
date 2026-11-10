import { PartiesView, PartyDetailsView } from '@pos/ui'
import { useLocation, useNavigate } from 'react-router-dom'
import { PARTIES_PATH } from '../config'

export default function Parties() {
  const navigate = useNavigate()
  const { search } = useLocation()
  return <PartiesView basePath={PARTIES_PATH} onOpenParty={id => {
    void navigate(`${PARTIES_PATH}/${encodeURIComponent(id)}${search}`)
  }} />
}

export function PartyDetails() {
  return <PartyDetailsView basePath={PARTIES_PATH} />
}
