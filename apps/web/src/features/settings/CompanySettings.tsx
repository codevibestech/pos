import { ConnectedCompanySettings } from '@pos/ui/business-settings'
import { sessionController } from '../auth/session.ts'
import './company-settings.css'

export default function CompanySettings() {
  return (
    <div className="web-business-settings">
      <ConnectedCompanySettings source={sessionController} saveInFooter />
    </div>
  )
}
