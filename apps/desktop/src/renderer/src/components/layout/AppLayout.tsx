import { MainSidebar, SettingsSidebar, useAppStore, WorkspaceUIProvider } from '@pos/ui'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useWorkspaceAdapter } from '../../platform/workspaceAdapter'

export default function AppLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const currentUser = useAppStore((state) => state.currentUser)
  const adapter = useWorkspaceAdapter(currentUser)
  const sidebar = {
    currentUser, pathname: location.pathname,
    onNavigate: (path: string) => { void navigate(path) },
    onLogout: () => { void navigate('/', { state: { logout: true } }) },
    onCreateInvoice: () => { void navigate('/app/sales/invoices/new') },
  }
  return <WorkspaceUIProvider value={adapter}>
    <div className="min-h-dvh bg-bg">
      {location.pathname.startsWith('/app/settings') ? <SettingsSidebar {...sidebar} /> : <MainSidebar {...sidebar} />}
      <main className="ml-64 min-h-dvh"><Outlet /></main>
    </div>
  </WorkspaceUIProvider>
}
