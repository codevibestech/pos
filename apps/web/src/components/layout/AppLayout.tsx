import { WorkspaceNavigation, useAppStore, WorkspaceUIProvider } from '@pos/ui'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useWorkspaceAdapter } from '../../platform/workspaceAdapter'
import { PARTIES_PATH } from '../../config'

export default function AppLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const currentUser = useAppStore((state) => state.currentUser)
  const adapter = useWorkspaceAdapter(currentUser)
  const sidebar = {
    currentUser, pathname: location.pathname.replace(PARTIES_PATH, '/app/parties'),
    onNavigate: (path: string) => { void navigate(path.replace(/^\/app\/parties(?=\/|$)/, PARTIES_PATH)) },
    onLogout: () => { void navigate('/', { state: { logout: true } }) },
    onCreateInvoice: () => { void navigate('/app/sales/invoices/new') },
  }
  return <WorkspaceUIProvider value={adapter}>
    <div className="web-workspace min-h-dvh bg-bg">
      <WorkspaceNavigation {...sidebar} settings={location.pathname.startsWith('/app/settings')} />
      <main className="min-w-0 lg:ml-64"><Outlet /></main>
    </div>
  </WorkspaceUIProvider>
}
