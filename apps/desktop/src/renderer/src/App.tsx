import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from '@pos/ui'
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
import ManageUsers from './pages/settings/ManageUsers'
import AuditVoucher from './pages/reports/AuditVoucher'

function ManageUsersRedirect() {
  const location = useLocation()
  return <Navigate to={'/app/settings/users' + location.search} replace />
}

function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/create-account" element={<CreateAccount />} />
        <Route path="/app" element={<AuthGate><AppLayout /></AuthGate>}>
          <Route path="reports/audit-voucher/:activityId" element={<AuditVoucher />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="items" element={<Inventory />} />
          <Route path="items/godowns" element={<Inventory showGodowns />} />
          <Route path="reports/stock-summary" element={<InventoryReportPending backTo="/app/items" />} />
          <Route path="reports/show" element={<InventoryReportPending backTo="/app/items" />} />
          <Route path="parties" element={<Parties />} />
          <Route path="parties/new" element={<Parties />} />
          <Route path="parties/:partyId" element={<PartyDetails />} />
          <Route path="settings/account" element={<AccountSettings />} />
          <Route path="settings/company" element={<CompanySettings />} />
          <Route path="settings/tally-export" element={<TallyExport />} />
          <Route path="manage-users" element={<ManageUsersRedirect />} />
          <Route path="settings/users" element={<ManageUsers />} />
          <Route path="settings/user-management" element={<ManageUsersRedirect />} />
          <Route path="*" element={null} />
        </Route>
      </Routes>
      <Toaster />
    </>
  )
}

export default App
