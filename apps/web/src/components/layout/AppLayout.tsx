import { CREATE_CREDIT_NOTE_PATH, CREATE_SALES_INVOICE_PATH, HybridWorkspace, LoadingSpinner, SALES_INVOICES_PATH, WorkspaceUIProvider, toast, useUIAction } from '@pos/ui'
import { useBusinessSwitch } from '@pos/ui/auth'
import { Suspense, useMemo, useState } from 'react'
import { SessionStorageError } from '@pos/api-client'

import { useAuth } from '../../platform/AuthProvider'
import { readSession, sessionController } from '../../platform/session'
import { matchPath, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useWorkspaceAdapter } from '../../platform/workspaceAdapter'
import { BRAND, PARTIES_PATH } from '../../config'

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('pos.web.sidebar.collapsed') === 'true' }
    catch { return false }
  })
  const changeCollapsed = (value: boolean) => {
    setCollapsed(value)
    try { localStorage.setItem('pos.web.sidebar.collapsed', String(value)) }
    catch { /* The layout can still collapse when storage is unavailable. */ }
  }
  const location = useLocation()
  const navigate = useNavigate()
  const auth = useAuth()
  const logoutAction = useUIAction()
  const logoutIntent = useMemo(() => ({}), [])
  const logout = () => { void logoutAction.run(async () => {
    try { await sessionController.logout() }
    catch (failure) {
      if (failure instanceof SessionStorageError) throw failure
      toast.warning('Signed out on this browser. Server logout could not be confirmed.')
    }
    void navigate('/', { replace: true })
  }, logoutIntent) }
  const business = auth.session?.businesses.find(row => row.id === auth.context?.businessId)
  const adapter = useWorkspaceAdapter()
  const businessSwitch = useBusinessSwitch(readSession, sessionController.switchBusiness)
  const invoiceCustomize = location.pathname.replace(/\/$/, '') === '/app/settings/invoice/customise'
  const createSalesInvoice = matchPath(CREATE_SALES_INVOICE_PATH + '/:invoiceId?', location.pathname)
  const hideNavigation = invoiceCustomize || createSalesInvoice || matchPath(CREATE_CREDIT_NOTE_PATH, location.pathname)
  const invoiceSettingsPage = invoiceCustomize || location.pathname.replace(/\/$/, '') === '/app/settings/invoice'
  const sidebar = {
    canCreateInvoice: Boolean(auth.context?.businessId),
    availableCreatePaths: ['/app/parties/new'],
    businessSelection: {
      selectedId: auth.context?.businessId ?? null,
      options: auth.session?.businesses ?? [],
      pending: businessSwitch.pending,
      onSelect: businessSwitch.select,
    },
    currentUser: null, businessLabel: business?.name ?? 'No business selected', pathname: location.pathname.replace(PARTIES_PATH, '/app/parties').replace('/app/home/items', '/app/items').replace(SALES_INVOICES_PATH, '/app/sales/invoices'),
    onNavigate: (path: string) => { void navigate(path === '/app/sales/invoices' ? SALES_INVOICES_PATH : path.replace(/^\/app\/parties(?=\/|$)/, PARTIES_PATH)) },
    onLogout: logout,
    onCreateInvoice: () => { void navigate(CREATE_SALES_INVOICE_PATH) },
  }
  const content = <Suspense fallback={<LoadingSpinner />}>
    {businessSwitch.pending ? <LoadingSpinner label="Switching business" /> : <Outlet />}
  </Suspense>
  return <WorkspaceUIProvider value={adapter}>
    <div className={`web-workspace min-h-dvh bg-bg${invoiceSettingsPage ? ' web-invoice-settings' : ''}${invoiceCustomize ? ' web-invoice-customize' : ''}`}>
      {hideNavigation ? <main className="min-w-0">{content}</main> :
        <HybridWorkspace {...sidebar} brand={BRAND} collapsed={collapsed} onCollapsedChange={changeCollapsed}>
          {content}
        </HybridWorkspace>}
    </div>
  </WorkspaceUIProvider>
}
