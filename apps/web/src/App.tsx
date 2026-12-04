import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AsyncError, CREATE_CREDIT_NOTE_PATH, CREATE_SALES_INVOICE_PATH, LoadingSpinner, SALES_INVOICES_PATH, SALES_INVOICE_DETAIL_PATH, Toaster } from '@pos/ui'
import AppLayout from './components/layout/AppLayout'
import { AGEING_REPORT_PATH, BARCODE_PRINT_PATH, PARTIES_PATH } from './config'
import { AuthGate } from './platform/AuthGate'
import { USER_INVITATION_ROUTE } from './platform/userInvitationLink'

const CreateAccount = lazy(() => import('./pages/CreateAccount'))
const AcceptUserInvitation = lazy(() => import('./pages/AcceptUserInvitation'))
const OnlineOrders = lazy(() => import('./pages/OnlineOrders'))
const Storefront = lazy(() => import('./pages/Storefront'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Inventory = lazy(() => import('./pages/Inventory'))
const BarcodePrinting = lazy(() => import('./pages/BarcodePrinting'))
const Parties = lazy(() => import('./pages/Parties'))
const SalesInvoices = lazy(() => import('./pages/SalesInvoices'))
const SalesInvoiceDetail = lazy(() => import('./pages/SalesInvoiceDetail'))
const CreateSalesInvoice = lazy(() => import('./pages/CreateSalesInvoice'))
const PartyDetails = lazy(() => import('./pages/PartyDetails'))
const Landing = lazy(() => import('./pages/Landing'))
const CompanySettings = lazy(() => import('./pages/settings/CompanySettings'))
const AccountSettings = lazy(() => import('./pages/settings/AccountSettings'))
const PrintSettings = lazy(() => import('./pages/settings/PrintSettings'))
const InvoiceSettingsPage = lazy(() => import('./pages/settings/InvoiceSettings'))
const WebInvoiceCustomizePage = lazy(() => import('./pages/settings/InvoiceSettings').then(module => ({ default: module.WebInvoiceCustomizePage })))
const TallyExport = lazy(() => import('./pages/settings/TallyExport'))
const ManageUsers = lazy(() => import('./pages/settings/ManageUsers'))
const CAReportsSharing = lazy(() => import('./pages/settings/ManageUsers').then(module => ({ default: module.WebCAReportsSharing })))
const CashBank = lazy(() => import('./pages/CashBank'))
const Expenses = lazy(() => import('./pages/Expenses'))
const StaffAttendance = lazy(() => import('./pages/StaffAttendance'))
const AuditVoucher = lazy(() => import('./pages/reports/AuditVoucher'))
const PartyReport = lazy(() => import('./pages/reports/PartyReport'))
const SalesReportPending = lazy(() => import('./pages/reports/PartyReport').then(module => ({ default: module.SalesReportPending })))
const AgeingReport = lazy(() => import('./pages/reports/AgeingReport'))

function ManageUsersRedirect() {
  const location = useLocation()
  return <Navigate to={'/app/settings/users' + location.search + location.hash} replace />
}

function LegacyPartiesRedirect() {
  const location = useLocation()
  return <Navigate to={PARTIES_PATH + (location.pathname.endsWith('/new') ? '/new' : '') + location.search + location.hash} state={location.state} replace />
}


function App() {
  return (
    <>
      <Suspense fallback={<LoadingSpinner fullPage />}><Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/create-account" element={<CreateAccount />} />
        <Route path={USER_INVITATION_ROUTE} element={<AcceptUserInvitation />} />
        <Route path="/store/:slug/*" element={<Storefront />} />
        <Route path="/preview/store/:slug/*" element={<Storefront />} />
        <Route path="/preview/online-orders/*" element={<OnlineOrders />} />
        <Route path="/preview/online-orders/quotation/view/:orderId" element={<OnlineOrders quotationPage />} />
        <Route path="/preview/online-orders/quotation/history/:orderId" element={<OnlineOrders quotationPage historyPage />} />
        <Route path="/preview/online-orders/quotation/create/:orderId" element={<OnlineOrders quotationPage conversion />} />
        <Route path="/app/home/vouchers/quotation/create/:orderId" element={<AuthGate><OnlineOrders quotationPage conversion /></AuthGate>} />
        <Route path="/app" element={<AuthGate><AppLayout /></AuthGate>}>
          <Route path="reports/audit-voucher/:activityId" element={<AuditVoucher />} />
          <Route path="reports/show" element={<PartyReport />} />
          <Route path="reports/staff-sales-summary" element={<SalesReportPending title="Sales Summary" />} />
          <Route path="reports/gstr1" element={<SalesReportPending title="GSTR-1 (Sales)" />} />
          <Route path="reports/stock-summary" element={<AsyncError title="The stock summary report is still in development." />} />
          <Route path={AGEING_REPORT_PATH} element={<AgeingReport />} />
          <Route path="setup" element={<Navigate to="/app/settings/company" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="home/vouchers/online_orders" element={<OnlineOrders />} />
          <Route path="home/vouchers/quotation/view/:orderId" element={<OnlineOrders quotationPage />} />
          <Route path="home/vouchers/quotation/history/:orderId" element={<OnlineOrders quotationPage historyPage />} />
          <Route path="home/vouchers/online_orders/general-settings" element={<OnlineOrders settingsPage />} />
          <Route path="online-orders" element={<Navigate to="/app/home/vouchers/online_orders" replace />} />
          <Route path={SALES_INVOICES_PATH} element={<SalesInvoices />} />
          <Route path={SALES_INVOICE_DETAIL_PATH} element={<SalesInvoiceDetail />} />
          <Route path="sales/invoices" element={<Navigate to={SALES_INVOICES_PATH} replace />} />
          <Route path={CREATE_SALES_INVOICE_PATH} element={<CreateSalesInvoice />} />
          <Route path={CREATE_CREDIT_NOTE_PATH} element={<CreateSalesInvoice creditNote />} />
          <Route path={CREATE_SALES_INVOICE_PATH + '/:invoiceId'} element={<CreateSalesInvoice />} />
          <Route path="sales/invoices/new" element={<Navigate to={CREATE_SALES_INVOICE_PATH} replace />} />
          <Route path="vouchers/sales_invoice/create" element={<Navigate to={CREATE_SALES_INVOICE_PATH} replace />} />
          <Route path="/app/items" element={<Navigate to="/app/home/items" replace />} />
          <Route path="/app/home/items" element={<Inventory />} />
          <Route path={BARCODE_PRINT_PATH} element={<BarcodePrinting />} />
          <Route path="/app/items/godowns" element={<Navigate to="/app/home/items/godowns" replace />} />
          <Route path="/app/home/items/godowns" element={<Inventory showGodowns />} />
          <Route path={PARTIES_PATH} element={<Parties />} />
          <Route path={`${PARTIES_PATH}/new`} element={<Parties />} />
          <Route path={`${PARTIES_PATH}/:partyId`} element={<PartyDetails />} />
          <Route path="parties" element={<LegacyPartiesRedirect />} />
          <Route path="parties/new" element={<LegacyPartiesRedirect />} />
          <Route path="settings/account" element={<AccountSettings />} />
          <Route path="settings/print-settings" element={<PrintSettings />} />
          <Route path="settings/invoice" element={<InvoiceSettingsPage />} />
          <Route path="settings/invoice/customise" element={<WebInvoiceCustomizePage />} />
          <Route path="settings/invoice-settings" element={<Navigate to="/app/settings/invoice" replace />} />
          <Route path="settings/company" element={<CompanySettings />} />
          <Route path="settings/tally-export" element={<TallyExport />} />
          <Route path="manage-users" element={<ManageUsers />} />
          <Route path="cash-bank/*" element={<CashBank />} />
          <Route path="home/cash-bank/*" element={<CashBank />} />
          <Route path="expenses/*" element={<Expenses />} />
          <Route path="home/vouchers/expense" element={<Navigate to="/app/expenses" replace />} />
          <Route path="home/vouchers/expense/create" element={<Navigate to="/app/expenses/new" replace />} />
          <Route path="staff-attendance-payroll" element={<StaffAttendance />} />
          <Route path="staff-management" element={<Navigate to="/app/staff-attendance-payroll" replace />} />
          <Route path="settings/users" element={<ManageUsers />} />
          <Route path="settings/ca-reports-sharing" element={<CAReportsSharing />} />
          <Route path="settings/user-management" element={<ManageUsersRedirect />} />
          <Route path="*" element={<div className="p-6">This page is not connected yet.</div>} />
        </Route>
      </Routes></Suspense>
      <Toaster />
    </>
  )
}

export default App
