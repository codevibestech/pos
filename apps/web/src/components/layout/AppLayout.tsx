import { BusinessSettingsPreviewProvider } from '../../pages/settings/BusinessSettingsPreview'
import { Outlet, useLocation } from 'react-router-dom'
import { MainSidebar, SettingsSidebar } from './Sidebar'

export default function AppLayout() {
  const location = useLocation()
  const inSettings = location.pathname.startsWith('/app/settings')

  return (
    <div className="min-h-dvh bg-bg">
      {inSettings ? <SettingsSidebar /> : <MainSidebar />}
      <main className="ml-64 min-h-dvh">
        <BusinessSettingsPreviewProvider><Outlet /></BusinessSettingsPreviewProvider>
      </main>
    </div>
  )
}
