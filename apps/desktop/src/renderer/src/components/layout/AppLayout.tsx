import { HybridWorkspace, navigationPathname, LoadingSpinner, toast, useUIAction, WorkspaceUIProvider } from '@pos/ui'
import { useAuth, useBusinessSwitch } from '@pos/ui/auth'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useWorkspaceAdapter } from '../../platform/workspaceAdapter'
import { desktopAuth } from '../../platform/auth'
import { BRAND } from '../../config'
import { SyncStatus } from '../sync/SyncStatus'
import { QuotationDemoProvider, SalesVoucherDemoProvider } from '@pos/ui/workspace-demos'
import { desktopOnlineClient } from '../../platform/online'

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('pos.desktop.sidebar.collapsed') === 'true' }
    catch { return false }
  })
  const changeCollapsed = (value: boolean) => {
    setCollapsed(value)
    try { localStorage.setItem('pos.desktop.sidebar.collapsed', String(value)) }
    catch { /* Keep the layout usable when storage is unavailable. */ }
  }
  const location = useLocation()
  const navigate = useNavigate()
  const auth = useAuth()
  const queries = useQueryClient()
  useEffect(() => window.api.storage.observe(scope => {
    if (scope.userId !== auth.context?.userId || scope.businessId !== auth.context?.businessId) return
    void queries.invalidateQueries()
  }), [auth.context?.userId, auth.context?.businessId, queries])
  const adapter = useWorkspaceAdapter()
  const logoutAction = useUIAction()
  const logoutIntent = useMemo(() => ({}), [])
  const readSession = useCallback(() => auth.session && ({
    businesses: auth.session.businesses,
    businessId: auth.context?.businessId ?? null,
  }), [auth.session, auth.context?.businessId])
  const businessSwitch = useBusinessSwitch(readSession, desktopAuth.switchBusiness, auth.reload)
  const business = auth.session?.businesses.find(row => row.id === auth.context?.businessId)
  const sidebar = {
    currentUser: null, businessLabel: business?.name ?? 'No business selected', pathname: navigationPathname(location.pathname),
    canCreateInvoice: auth.canWrite,
    businessSelection: {
      selectedId: auth.context?.businessId ?? null,
      options: auth.session?.businesses ?? [],
      pending: businessSwitch.pending || logoutAction.pending,
      onSelect: businessSwitch.select,
    },
    onNavigate: (path: string) => { if (!businessSwitch.pending) void navigate(path) },
    onLogout: () => {
      if (businessSwitch.pending) return
      void logoutAction.run(async () => {
        const confirmed = await desktopAuth.logout()
        if (!confirmed) {
          toast.warning('Signed out on this device. Server logout could not be confirmed.')
        }
        await auth.reload()
        void navigate('/', { replace: true })
      }, logoutIntent)
    },
    onCreateInvoice: () => { void navigate('/app/sales/invoices/new') },
  }
  const banks = auth.context?.businessId ? desktopOnlineClient(auth.context, 'bankAccounts') : null
  return <WorkspaceUIProvider value={adapter}><QuotationDemoProvider key={auth.context?.userId + ':' + auth.context?.businessId}
    accounts={banks && auth.context?.businessId ? { scope: auth.context.userId + ':' + auth.context.businessId,
      list: async () => (await banks.list()).bankAccounts, loadQr: async id => (await banks.paymentQr(id)).paymentQr } : undefined}><SalesVoucherDemoProvider>
    <div className="min-h-dvh bg-bg">
      <HybridWorkspace {...sidebar} brand={BRAND} collapsed={collapsed} onCollapsedChange={changeCollapsed}>
        <SyncStatus>
        {auth.offlineAccess && <p role="status" className="border-b border-border bg-amber-50 px-3 py-2 text-sm">
          {auth.offlineAccess.reason === 'bootstrap_required' ? 'Reconnect to finish downloading this business before using it offline.'
            : auth.offlineAccess.reason === 'clock_rollback' ? 'The system clock changed. Changes are paused; reconnect to authorize this business.'
            : auth.offlineAccess.reason === 'offline_expired' ? 'Offline authorization expired. Changes are paused; reconnect to authorize this business.'
            : auth.offlineAccess.canWrite ? 'Working offline.' : 'Working offline with read access.'}
        </p>}
        {businessSwitch.pending ? <LoadingSpinner label="Switching business" /> : <Outlet />}
        </SyncStatus>
      </HybridWorkspace>
    </div>
  </SalesVoucherDemoProvider></QuotationDemoProvider></WorkspaceUIProvider>
}
