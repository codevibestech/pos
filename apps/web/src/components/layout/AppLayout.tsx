import { CREATE_SALES_INVOICE_PATH, LoadingSpinner, SALES_INVOICES_PATH, WorkspaceNavigation, WorkspaceUIProvider, toast, useUIAction } from '@pos/ui'
import { useBusinessSwitch } from '@pos/ui/auth'
import { Suspense, useMemo } from 'react'
import { SessionStorageError } from '@pos/api-client'

import { useAuth } from '../../platform/AuthProvider'
import { readSession, sessionController } from '../../platform/session'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useWorkspaceAdapter } from '../../platform/workspaceAdapter'
import { PARTIES_PATH } from '../../config'

export default function AppLayout() {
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
  const createSalesInvoice = location.pathname.replace(/\/$/, '') === CREATE_SALES_INVOICE_PATH
  const hideNavigation = invoiceCustomize || createSalesInvoice
  const invoiceSettingsPage = invoiceCustomize || location.pathname.replace(/\/$/, '') === '/app/settings/invoice'
  const sidebar = {
    canCreateInvoice: false,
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
  return <WorkspaceUIProvider value={adapter}>
    <div className={`web-workspace min-h-dvh bg-bg${invoiceSettingsPage ? ' web-invoice-settings' : ''}${invoiceCustomize ? ' web-invoice-customize' : ''}`}>
      {!hideNavigation && <WorkspaceNavigation {...sidebar} settings={location.pathname.startsWith('/app/settings')} />}
      <main className={`min-w-0${hideNavigation ? '' : ' lg:ml-64'}`}>
        <Suspense fallback={<LoadingSpinner />}>
          {businessSwitch.pending ? <LoadingSpinner label="Switching business" /> : <Outlet />}
        </Suspense>
      </main>
    </div>
  </WorkspaceUIProvider>
}
