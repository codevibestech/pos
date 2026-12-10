import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { Toaster, AsyncError, AgeingReportView } from '@pos/ui'
import { CREATE_QUOTATION_PATH, QUOTATIONS_PATH, PAYMENT_IN_PATH, SALES_RETURNS_PATH, DEMO_SALES_INVOICE_DETAIL_PATH, BARCODE_PRINT_PATH, AGEING_REPORT_PATH, SALES_INVOICE_DETAIL_PATH, SALES_INVOICES_PATH, CREATE_SALES_INVOICE_PATH, CREATE_CREDIT_NOTE_PATH, WORKSPACE_PARTIES_PATH } from '@pos/contracts'
import { SalesVoucherPage, SettledInvoicePage } from '@pos/ui/workspace-demos'
import QuotationPage from './pages/SavedQuotations'
import { DesktopCashBank, DesktopExpenses, DesktopInvoiceSettings, DesktopPrinting, DesktopStaff } from './pages/ParityPages'
import { AuthGate } from '@pos/ui/auth'
import { InventoryReportPending } from '@pos/ui/inventory'
import AppLayout from './components/layout/AppLayout'
import CreateAccount from './pages/CreateAccount'
import Dashboard from './pages/Dashboard'
import Inventory from './pages/Inventory'
import Parties, { PartyDetails } from './pages/Parties'
import Landing from './pages/Landing'
import CompanySettings from './pages/settings/CompanySettings'
import AccountSettings from './pages/settings/AccountSettings'
import TallyExport from './pages/settings/TallyExport'
import ManageUsers, { DesktopCAReportsSharing } from './pages/settings/ManageUsers'
import AuditVoucher from './pages/reports/AuditVoucher'
import { PARTIES_PATH } from './config'
import PartyReport from './pages/reports/PartyReport'
import SalesInvoiceDetail from './pages/SalesInvoiceDetail'
import SalesInvoices from './pages/SalesInvoices'
import CreateSalesInvoice from './pages/CreateSalesInvoice'
import CreateSalesReturn from './pages/CreateSalesReturn'
import OnlineOrders from './pages/OnlineOrders'

function ManageUsersRedirect() {
  const location = useLocation()
  return <Navigate to={'/app/settings/users' + location.search} replace />
}

function OnlineConversionRoute() {
  const { orderId = '' } = useParams()
  return <CreateSalesInvoice key={orderId} onlineOrderId={orderId} />
}

function LegacyPartiesRedirect() {
  const location = useLocation()
  const suffix = location.pathname.slice('/app/parties'.length)
  return <Navigate to={WORKSPACE_PARTIES_PATH + suffix + location.search + location.hash} state={location.state} replace />
}
function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/create-account" element={<CreateAccount />} />
        <Route path="/app" element={<AuthGate><AppLayout /></AuthGate>}>
          <Route path="reports/audit-voucher/:activityId" element={<AuditVoucher />} />
          <Route path="setup" element={<Navigate to="/app/settings/company" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="items" element={<Inventory />} />
          <Route path="items/godowns" element={<Inventory showGodowns />} />
          <Route path="reports/stock-summary" element={<InventoryReportPending backTo="/app/items" />} />
          <Route path="reports/show" element={<PartyReport />} />
          <Route path={AGEING_REPORT_PATH} element={<AgeingReportView backTo={PARTIES_PATH} />} />
          <Route path={SALES_INVOICES_PATH} element={<SalesInvoices/>}/>
          <Route path={CREATE_SALES_INVOICE_PATH} element={<CreateSalesInvoice/>}/>
          <Route path={CREATE_SALES_INVOICE_PATH+'/:invoiceId'} element={<CreateSalesInvoice/>}/>
          <Route path={CREATE_CREDIT_NOTE_PATH} element={<CreateSalesReturn/>}/>
          <Route path="sales/invoices" element={<Navigate to={SALES_INVOICES_PATH} replace/>}/>
          <Route path="sales/invoices/new" element={<Navigate to={CREATE_SALES_INVOICE_PATH} replace/>}/>
          <Route path="vouchers/sales_invoice/create" element={<Navigate to={CREATE_SALES_INVOICE_PATH} replace/>}/>
          <Route path={SALES_INVOICE_DETAIL_PATH} element={<SalesInvoiceDetail />} />
          <Route path="parties" element={<LegacyPartiesRedirect />} />
          <Route path="parties/new" element={<LegacyPartiesRedirect />} />
          <Route path="parties/:partyId" element={<LegacyPartiesRedirect />} />
          <Route path="settings/account" element={<AccountSettings />} />
          <Route path="settings/company" element={<CompanySettings />} />
          <Route path="settings/tally-export" element={<TallyExport />} />
          <Route path="manage-users" element={<ManageUsersRedirect />} />
          <Route path="settings/users" element={<ManageUsers />} />
          <Route path="settings/user-management" element={<ManageUsersRedirect />} />
          <Route path="home/items" element={<Inventory/>}/>
          <Route path="home/items/godowns" element={<Inventory showGodowns/>}/>
          <Route path="home/parties" element={<Parties/>}/>
          <Route path="home/parties/new" element={<Parties/>}/>
          <Route path="home/parties/:partyId" element={<PartyDetails/>}/>
          <Route path={BARCODE_PRINT_PATH} element={<DesktopPrinting/>}/>
          <Route path="settings/print-settings" element={<DesktopPrinting settings/>}/>
          <Route path="settings/invoice" element={<DesktopInvoiceSettings/>}/>
          <Route path="settings/invoice/customise" element={<DesktopInvoiceSettings customize/>}/>
          <Route path="settings/invoice-settings" element={<Navigate to="/app/settings/invoice" replace/>}/>
          <Route path="settings/ca-reports-sharing" element={<DesktopCAReportsSharing/>}/>
          <Route path="cash-bank/*" element={<DesktopCashBank/>}/>
          <Route path="home/cash-bank/*" element={<DesktopCashBank/>}/>
          <Route path="expenses/*" element={<DesktopExpenses/>}/>
          <Route path="home/vouchers/expense" element={<Navigate to="/app/expenses" replace/>}/>
          <Route path="home/vouchers/expense/create" element={<Navigate to="/app/expenses/new" replace/>}/>
          <Route path="staff-attendance-payroll" element={<DesktopStaff/>}/>
          <Route path="home/vouchers/online_orders" element={<OnlineOrders/>}/>
          <Route path="home/vouchers/online_orders/general-settings" element={<OnlineOrders settingsPage/>}/>
          <Route path="home/vouchers/quotation/view/:orderId" element={<OnlineOrders quotationPage/>}/>
          <Route path="home/vouchers/quotation/history/:orderId" element={<OnlineOrders quotationPage historyPage/>}/>
          <Route path="home/vouchers/quotation/create/:orderId" element={<OnlineConversionRoute/>}/>
          <Route path="online-orders" element={<Navigate to="/app/home/vouchers/online_orders" replace/>}/>
          <Route path="staff-management" element={<Navigate to="/app/staff-attendance-payroll" replace/>}/>
          <Route path={QUOTATIONS_PATH} element={<QuotationPage page="list"/>}/>
          <Route path={CREATE_QUOTATION_PATH} element={<QuotationPage page="new"/>}/>
          <Route path="sales/quotations" element={<Navigate to={QUOTATIONS_PATH} replace/>}/>
          <Route path="sales/quotations/new" element={<Navigate to={CREATE_QUOTATION_PATH} replace/>}/>
          <Route path={DEMO_SALES_INVOICE_DETAIL_PATH} element={<SettledInvoicePage/>}/>
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId'} element={<QuotationPage page="detail"/>}/>
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId/edit'} element={<QuotationPage page="edit"/>}/>
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId/duplicate'} element={<QuotationPage page="duplicate"/>}/>
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId/history'} element={<QuotationPage page="history"/>}/>
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId/convert'} element={<QuotationPage page="convert"/>}/>
          <Route path={QUOTATIONS_PATH + '/manual/:quoteId/invoice'} element={<QuotationPage page="invoice"/>}/>
          <Route path={PAYMENT_IN_PATH + ''} element={<SalesVoucherPage key="payment-list" kind="payment" page="list"/>}/>
          <Route path={PAYMENT_IN_PATH + '/create'} element={<SalesVoucherPage key="payment-new" kind="payment" page="new"/>}/>
          <Route path={PAYMENT_IN_PATH + '/view/:voucherId'} element={<SalesVoucherPage key="payment-detail" kind="payment" page="detail"/>}/>
          <Route path={PAYMENT_IN_PATH + '/view/:voucherId/edit'} element={<SalesVoucherPage key="payment-edit" kind="payment" page="edit"/>}/>
          <Route path={SALES_RETURNS_PATH + ''} element={<SalesVoucherPage key="return-list" kind="return" page="list"/>}/>
          <Route path={SALES_RETURNS_PATH + '/create'} element={<SalesVoucherPage key="return-new" kind="return" page="new"/>}/>
          <Route path={SALES_RETURNS_PATH + '/view/:voucherId'} element={<SalesVoucherPage key="return-detail" kind="return" page="detail"/>}/>
          <Route path={SALES_RETURNS_PATH + '/view/:voucherId/edit'} element={<SalesVoucherPage key="return-edit" kind="return" page="edit"/>}/>
          <Route path={SALES_RETURNS_PATH + '/view/:voucherId/history'} element={<SalesVoucherPage key="return-history" kind="return" page="history"/>}/>
          <Route path={SALES_RETURNS_PATH + '/view/:voucherId/duplicate'} element={<SalesVoucherPage key="return-duplicate" kind="return" page="duplicate"/>}/>
          <Route path="sales/payment-in" element={<Navigate to={PAYMENT_IN_PATH} replace/>}/>
          <Route path="sales/payment-in/new" element={<Navigate to={PAYMENT_IN_PATH + '/create'} replace/>}/>
          <Route path="sales/returns" element={<Navigate to={SALES_RETURNS_PATH} replace/>}/>
          <Route path="sales/returns/new" element={<Navigate to={SALES_RETURNS_PATH + '/create'} replace/>}/>
          <Route path="reports/staff-sales-summary" element={<AsyncError title="Sales Summary is still in development."/>}/>
          <Route path="reports/gstr1" element={<AsyncError title="GSTR-1 is still in development."/>}/>
          <Route path="*" element={<AsyncError title="This page is not connected yet."/>} />
        </Route>
      </Routes>
      <Toaster />
    </>
  )
}

export default App
