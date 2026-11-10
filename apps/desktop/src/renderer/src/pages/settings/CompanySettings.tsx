import { ConnectedCompanySettings } from '@pos/ui/business-settings'
import { desktopAuth } from '../../platform/auth'

export default function CompanySettings() {
  return <ConnectedCompanySettings source={desktopAuth} />
}
