import { ConnectedCompanySettings } from '@pos/ui/business-settings'
import { sessionController } from '../../platform/session'

export default function CompanySettings() {
  return <ConnectedCompanySettings source={sessionController} />
}
