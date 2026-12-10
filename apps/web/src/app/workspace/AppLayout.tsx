import { CREATE_CREDIT_NOTE_PATH, CREATE_SALES_INVOICE_PATH, HybridWorkspace, LoadingSpinner, SALES_INVOICES_PATH, WorkspaceUIProvider, toast, useUIAction, type InvoiceListing } from '@pos/ui'
import { useBusinessSwitch } from '@pos/ui/auth'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { SessionStorageError } from '@pos/api-client'
import { CREATE_PURCHASE_DEBIT_NOTE_PATH, CREATE_PURCHASE_INVOICE_PATH, CREATE_QUOTATION_PATH, PAYMENT_IN_PATH, QUOTATIONS_PATH, SALES_RETURNS_PATH } from '@pos/contracts'

import { useAuth } from '../../features/auth/AuthProvider.tsx'
import { QuotationDemoProvider } from '../../features/quotations/QuotationDemoProvider.tsx'
import { SalesVoucherDemoProvider } from '../../features/sales-vouchers/SalesVoucherDemoProvider.tsx'
import { readSession, sessionController } from '../../features/auth/session.ts'
import { matchPath, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useWorkspaceAdapter } from './useWorkspaceAdapter.ts'
import { BRAND, PARTIES_PATH } from '../../config.ts'

export type WorkspaceOutletContext = { purchaseInvoiceListing?: InvoiceListing }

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
  const hasBusiness = Boolean(auth.context?.businessId)
  const outletContext = useMemo<WorkspaceOutletContext>(() => ({}), [auth.context?.userId, auth.context?.businessId])
  useEffect(() => {
    if (!hasBusiness) return
    const openVoucher = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat ||
        document.querySelector('dialog[open]')) return
      const paths: Record<string, string> = { p: CREATE_PURCHASE_INVOICE_PATH, q: CREATE_QUOTATION_PATH, i: PAYMENT_IN_PATH + '/create', c: SALES_RETURNS_PATH + '/create' }
      const path = paths[event.key.toLowerCase()]
      if (!path) return
      event.preventDefault()
      void navigate(path)
    }
    window.addEventListener('keydown', openVoucher)
    return () => window.removeEventListener('keydown', openVoucher)
  }, [hasBusiness, navigate])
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
  const purchaseEditor = matchPath(CREATE_PURCHASE_INVOICE_PATH + '/:invoiceId?', location.pathname) || matchPath(CREATE_PURCHASE_DEBIT_NOTE_PATH, location.pathname)
  const quoteEditor = matchPath(CREATE_QUOTATION_PATH, location.pathname) ||
    ['edit', 'duplicate', 'convert'].some(page => matchPath(QUOTATIONS_PATH + '/manual/:id/' + page, location.pathname))
  const manualQuotation = matchPath(QUOTATIONS_PATH, location.pathname) || matchPath(QUOTATIONS_PATH + '/manual/*', location.pathname)
  const returnEditor = matchPath(SALES_RETURNS_PATH + '/create', location.pathname) ||
    ['edit', 'duplicate'].some(page => matchPath(SALES_RETURNS_PATH + '/view/:id/' + page, location.pathname))
  const hideNavigation = invoiceCustomize || createSalesInvoice || purchaseEditor || quoteEditor || returnEditor || matchPath(CREATE_CREDIT_NOTE_PATH, location.pathname)
  const invoiceSettingsPage = invoiceCustomize || location.pathname.replace(/\/$/, '') === '/app/settings/invoice'
  const sidebar = {
    canCreateInvoice: Boolean(auth.context?.businessId),
    availableCreatePaths: ['/app/purchases/new', '/app/parties/new', '/app/sales/quotations/new', '/app/sales/payment-in/new', '/app/sales/returns/new'],
    businessSelection: {
      selectedId: auth.context?.businessId ?? null,
      options: auth.session?.businesses ?? [],
      pending: businessSwitch.pending,
      onSelect: businessSwitch.select,
    },
    currentUser: null, businessLabel: business?.name ?? 'No business selected', pathname: manualQuotation ? '/app/sales/quotations' : location.pathname
      .replace(PARTIES_PATH, '/app/parties').replace('/app/home/items', '/app/items').replace(SALES_INVOICES_PATH, '/app/sales/invoices')
      .replace(PAYMENT_IN_PATH, '/app/sales/payment-in').replace(SALES_RETURNS_PATH, '/app/sales/returns'),
    onNavigate: (path: string) => {
      const target = path === '/app/sales/quotations' ? QUOTATIONS_PATH : path === '/app/sales/quotations/new' ? CREATE_QUOTATION_PATH :
        path === '/app/sales/invoices' ? SALES_INVOICES_PATH : path.replace(/^\/app\/parties(?=\/|$)/, PARTIES_PATH)
      void navigate(target)
    },
    onLogout: logout,
    onCreateInvoice: () => { void navigate(CREATE_SALES_INVOICE_PATH) },
  }
  const content = <Suspense fallback={<LoadingSpinner />}>
    {businessSwitch.pending ? <LoadingSpinner label="Switching business" /> : <Outlet context={outletContext} />}
  </Suspense>
  return <WorkspaceUIProvider value={adapter}><QuotationDemoProvider key={auth.context?.userId + ':' + auth.context?.businessId}><SalesVoucherDemoProvider>
    <div className={`web-workspace min-h-dvh bg-bg${invoiceSettingsPage ? ' web-invoice-settings' : ''}${invoiceCustomize ? ' web-invoice-customize' : ''}`}>
      {hideNavigation ? <main className="min-w-0">{content}</main> :
        <HybridWorkspace {...sidebar} purchaseInvoices brand={BRAND} collapsed={collapsed} onCollapsedChange={changeCollapsed}>
          {content}
        </HybridWorkspace>}
    </div>
  </SalesVoucherDemoProvider></QuotationDemoProvider></WorkspaceUIProvider>
}
