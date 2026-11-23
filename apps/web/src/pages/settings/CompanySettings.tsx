import { ConnectedCompanySettings } from '@pos/ui/business-settings'
import { sessionController } from '../../platform/session'
import './company-settings.css'

export default function CompanySettings() {
  return (
    <div className="web-business-settings">
      <ConnectedCompanySettings source={sessionController} saveInFooter />
    </div>
  )
}
