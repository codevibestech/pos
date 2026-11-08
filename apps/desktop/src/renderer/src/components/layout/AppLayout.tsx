import { MainSidebar, SettingsSidebar, toast, useUIAction, WorkspaceUIProvider } from '@pos/ui'
import { useAuth } from '@pos/ui/auth'
import { useMemo } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useWorkspaceAdapter } from '../../platform/workspaceAdapter'
import { desktopAuth } from '../../platform/auth'

export default function AppLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const auth = useAuth()
  const adapter = useWorkspaceAdapter()
  const logoutAction = useUIAction()
  const logoutIntent = useMemo(() => ({}), [])
  const business = auth.session?.businesses.find(row => row.id === auth.context?.businessId)
  const sidebar = {
    currentUser: null, businessLabel: business?.name ?? 'No business selected', pathname: location.pathname,
    canCreateInvoice: false,
    onNavigate: (path: string) => { void navigate(path) },
    onLogout: () => { void logoutAction.run(async () => {
      const confirmed = await desktopAuth.logout()
      if (!confirmed) {
        toast.warning('Signed out on this device. Server logout could not be confirmed.')
      }
      await auth.reload()
      void navigate('/', { replace: true })
    }, logoutIntent) },
    onCreateInvoice: () => { void navigate('/app/sales/invoices/new') },
  }
  return <WorkspaceUIProvider value={adapter}>
    <div className="min-h-dvh bg-bg">
      {location.pathname.startsWith('/app/settings') ? <SettingsSidebar {...sidebar} /> : <MainSidebar {...sidebar} />}
      <main className="ml-64 min-h-dvh"><Outlet /></main>
    </div>
  </WorkspaceUIProvider>
}
