import { lazy, Suspense } from 'react'
import { SalesVoucherPage, SettledInvoicePage } from '@pos/ui/workspace-demos'
import QuotationPage from './features/quotations/SavedQuotations.tsx'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AsyncError, CREATE_CREDIT_NOTE_PATH, CREATE_SALES_INVOICE_PATH, LoadingSpinner, SALES_INVOICES_PATH, SALES_INVOICE_DETAIL_PATH, Toaster } from '@pos/ui'
import { AuthGate } from '@pos/ui/auth'
import { CREATE_PURCHASE_DEBIT_NOTE_PATH, CREATE_PURCHASE_INVOICE_PATH, PURCHASE_INVOICES_PATH, PURCHASE_INVOICE_DETAIL_PATH, CREATE_QUOTATION_PATH, PAYMENT_IN_PATH, QUOTATIONS_PATH, SALES_RETURNS_PATH } from '@pos/contracts'
import { AGEING_REPORT_PATH, BARCODE_PRINT_PATH, DEMO_SALES_INVOICE_DETAIL_PATH, PARTIES_PATH } from './config'
import { USER_INVITATION_ROUTE } from './features/auth/userInvitationLink.ts'

const AppLayout = lazy(() => import('./app/workspace/AppLayout.tsx'))
const CreateAccount = lazy(() => import('./features/auth/CreateAccount.tsx'))
const AcceptUserInvitation = lazy(() => import('./features/auth/AcceptUserInvitation.tsx'))
const OnlineOrders = lazy(() => import('./features/online-orders/OnlineOrders.tsx'))
const Storefront = lazy(() => import('./features/online-orders/Storefront.tsx'))
const Dashboard = lazy(() => import('./app/workspace/Dashboard.tsx'))
const Inventory = lazy(() => import('./features/inventory/Inventory.tsx'))
const BarcodePrinting = lazy(() => import('./features/inventory/BarcodePrinting.tsx'))
const Parties = lazy(() => import('./features/parties/Parties.tsx'))
const SalesInvoices = lazy(() => import('./features/sales/SalesInvoices.tsx'))
const SalesInvoiceDetail = lazy(() => import('./features/sales/SalesInvoiceDetail.tsx'))
const CreateSalesInvoice = lazy(() => import('./features/sales/CreateSalesInvoice.tsx'))
const CreateSalesReturn = lazy(() => import('./features/sales/CreateSalesReturn.tsx'))
const PartyDetails = lazy(() => import('./features/parties/PartyDetails.tsx'))
const Landing = lazy(() => import('./features/auth/Landing.tsx'))
const CompanySettings = lazy(() => import('./features/settings/CompanySettings.tsx'))
const AccountSettings = lazy(() => import('./features/settings/AccountSettings.tsx'))
const PrintSettings = lazy(() => import('./features/settings/PrintSettings.tsx'))
const InvoiceSettingsPage = lazy(() => import('./features/settings/InvoiceSettings.tsx'))
const WebInvoiceCustomizePage = lazy(() => import('./features/settings/InvoiceSettings.tsx').then(module => ({ default: module.WebInvoiceCustomizePage })))
const TallyExport = lazy(() => import('./features/settings/TallyExport.tsx'))
const ManageUsers = lazy(() => import('./features/settings/ManageUsers.tsx'))
const CAReportsSharing = lazy(() => import('./features/settings/ManageUsers.tsx').then(module => ({ default: module.WebCAReportsSharing })))
const CashBank = lazy(() => import('./features/accounting/CashBank.tsx'))
const Expenses = lazy(() => import('./features/accounting/Expenses.tsx'))
const StaffAttendance = lazy(() => import('./features/staff/StaffAttendance.tsx'))
const AuditVoucher = lazy(() => import('./features/reports/AuditVoucher.tsx'))
const PartyReport = lazy(() => import('./features/reports/PartyReport.tsx'))
const SalesReportPending = lazy(() => import('./features/reports/SalesReportPending.tsx'))
const AgeingReport = lazy(() => import('./features/reports/AgeingReport.tsx'))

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
          <Route path="reports/gstr2" element={<SalesReportPending title="GSTR-2 (Purchase)" />} />
          <Route path="reports/gstr1" element={<SalesReportPending title="GSTR-1 (Sales)" />} />
          <Route path="reports/stock-summary" element={<AsyncError title="The stock summary report is still in development." />} />
          <Route path={AGEING_REPORT_PATH} element={<AgeingReport />} />
          <Route path="setup" element={<Navigate to="/app/settings/company" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="home/vouchers/online_orders" element={<OnlineOrders />} />
          <Route path="home/vouchers/quotation/view/:orderId" element={<OnlineOrders quotationPage />} />
          <Route path="home/vouchers/quotation/history/:orderId" element={<OnlineOrders quotationPage historyPage />} />
          <Route path={QUOTATIONS_PATH} element={<QuotationPage page="list" />} />
          <Route path={CREATE_QUOTATION_PATH} element={<QuotationPage page="new" />} />
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId'} element={<QuotationPage page="detail" />} />
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId/edit'} element={<QuotationPage page="edit" />} />
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId/duplicate'} element={<QuotationPage page="duplicate" />} />
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId/history'} element={<QuotationPage page="history" />} />
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId/convert'} element={<QuotationPage page="convert" />} />
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId/invoice'} element={<QuotationPage page="invoice" />} />
          <Route path="sales/quotations" element={<Navigate to={QUOTATIONS_PATH} replace />} />
          <Route path="sales/quotations/new" element={<Navigate to={CREATE_QUOTATION_PATH} replace />} />
          <Route path={PAYMENT_IN_PATH} element={<SalesVoucherPage key="payment-list" kind="payment" page="list" />} />
          <Route path={PAYMENT_IN_PATH + '/create'} element={<SalesVoucherPage key="payment-new" kind="payment" page="new" />} />
          <Route path={PAYMENT_IN_PATH + '/view/:voucherId'} element={<SalesVoucherPage key="payment-detail" kind="payment" page="detail" />} />
          <Route path={PAYMENT_IN_PATH + '/view/:voucherId/edit'} element={<SalesVoucherPage key="payment-edit" kind="payment" page="edit" />} />
          <Route path={SALES_RETURNS_PATH} element={<SalesVoucherPage key="return-list" kind="return" page="list" />} />
          <Route path={SALES_RETURNS_PATH + '/create'} element={<SalesVoucherPage key="return-new" kind="return" page="new" />} />
          <Route path={SALES_RETURNS_PATH + '/view/:voucherId'} element={<SalesVoucherPage key="return-detail" kind="return" page="detail" />} />
          <Route path={SALES_RETURNS_PATH + '/view/:voucherId/edit'} element={<SalesVoucherPage key="return-edit" kind="return" page="edit" />} />
          <Route path={SALES_RETURNS_PATH + '/view/:voucherId/history'} element={<SalesVoucherPage key="return-history" kind="return" page="history" />} />
          <Route path={SALES_RETURNS_PATH + '/view/:voucherId/duplicate'} element={<SalesVoucherPage key="return-duplicate" kind="return" page="duplicate" />} />
          <Route path="sales/payment-in" element={<Navigate to={PAYMENT_IN_PATH} replace />} />
          <Route path="sales/payment-in/new" element={<Navigate to={PAYMENT_IN_PATH + '/create'} replace />} />
          <Route path="sales/returns" element={<Navigate to={SALES_RETURNS_PATH} replace />} />
          <Route path="sales/returns/new" element={<Navigate to={SALES_RETURNS_PATH + '/create'} replace />} />
          <Route path="home/vouchers/online_orders/general-settings" element={<OnlineOrders settingsPage />} />
          <Route path="online-orders" element={<Navigate to="/app/home/vouchers/online_orders" replace />} />
          <Route path={PURCHASE_INVOICES_PATH} element={<SalesInvoices kind="purchase" />} />
          <Route path={PURCHASE_INVOICE_DETAIL_PATH} element={<SalesInvoiceDetail kind="purchase" />} />
          <Route path={PURCHASE_INVOICE_DETAIL_PATH + '/history'} element={<SalesInvoiceDetail kind="purchase" audit />} />
          <Route path={CREATE_PURCHASE_INVOICE_PATH} element={<CreateSalesInvoice kind="purchase" />} />
          <Route path={CREATE_PURCHASE_INVOICE_PATH + '/:invoiceId'} element={<CreateSalesInvoice kind="purchase" />} />
          <Route path={CREATE_PURCHASE_DEBIT_NOTE_PATH} element={<CreateSalesReturn kind="purchase" />} />
          <Route path="purchases" element={<Navigate to={PURCHASE_INVOICES_PATH} replace />} />
          <Route path="purchases/new" element={<Navigate to={CREATE_PURCHASE_INVOICE_PATH} replace />} />
          <Route path={SALES_INVOICES_PATH} element={<SalesInvoices />} />
          <Route path={DEMO_SALES_INVOICE_DETAIL_PATH} element={<SettledInvoicePage />} />
          <Route path={SALES_INVOICE_DETAIL_PATH} element={<SalesInvoiceDetail />} />
          <Route path="sales/invoices" element={<Navigate to={SALES_INVOICES_PATH} replace />} />
          <Route path={CREATE_SALES_INVOICE_PATH} element={<CreateSalesInvoice />} />
          <Route path={CREATE_CREDIT_NOTE_PATH} element={<CreateSalesReturn />} />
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
