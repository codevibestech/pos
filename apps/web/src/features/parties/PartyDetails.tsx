import { PartyDetailsView } from '@pos/ui'
import { PARTIES_PATH } from '../../config.ts'

export default function PartyDetails() {
  return <PartyDetailsView basePath={PARTIES_PATH} showHeadingRefresh={false} />
}
