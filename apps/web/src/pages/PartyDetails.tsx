import { PartyDetailsView } from '@pos/ui'
import { PARTIES_PATH } from '../config'

export default function PartyDetails() {
  return <PartyDetailsView basePath={PARTIES_PATH} showHeadingRefresh={false} />
}
