import { useEffect, useRef } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Toaster, toast, useAppStore } from '@pos/ui'
import AppLayout from './components/layout/AppLayout'
import CreateAccount from './pages/CreateAccount'
import Dashboard from './pages/Dashboard'
import Parties from './pages/Parties'
import PartyDetails from './pages/PartyDetails'
import Landing from './pages/Landing'
import CompanySettings from './pages/settings/CompanySettings'
import AccountSettings from './pages/settings/AccountSettings'
import InvoiceSettings, { WebInvoiceCustomizePage } from './pages/settings/InvoiceSettings'
import TallyExport from './pages/settings/TallyExport'
import ManageUsers from './pages/settings/ManageUsers'
import AuditVoucher from './pages/reports/AuditVoucher'
import PartyReport from './pages/reports/PartyReport'
import AgeingReport from './pages/reports/AgeingReport'
import { AGEING_REPORT_PATH, PARTIES_PATH } from './config'

function LandingRoute() {
  const location = useLocation()
  const navigate = useNavigate()
  const setCurrentUser = useAppStore((state) => state.setCurrentUser)
  const handled = useRef(false)
  useEffect(() => {
    if (!location.state?.logout || handled.current) return
    handled.current = true
    setCurrentUser(null)
    toast.success('Logged out')
    void navigate('/', { replace: true, state: null })
  }, [location.state, navigate, setCurrentUser])
  return <Landing />
}

function ManageUsersRedirect() {
  const location = useLocation()
  return <Navigate to={'/app/settings/users' + location.search} replace />
}

function LegacyPartiesRedirect() {
  const location = useLocation()
  return <Navigate to={PARTIES_PATH + (location.pathname.endsWith('/new') ? '/new' : '') + location.search + location.hash} state={location.state} replace />
}

function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<LandingRoute />} />
        <Route path="/create-account" element={<CreateAccount />} />
        <Route path="/app" element={<AppLayout />}>
          <Route path="reports/audit-voucher/:activityId" element={<AuditVoucher />} />
          <Route path="reports/show" element={<PartyReport />} />
          <Route path={AGEING_REPORT_PATH} element={<AgeingReport />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path={PARTIES_PATH} element={<Parties />} />
          <Route path={`${PARTIES_PATH}/new`} element={<Parties />} />
          <Route path={`${PARTIES_PATH}/:partyId`} element={<PartyDetails />} />
          <Route path="parties" element={<LegacyPartiesRedirect />} />
          <Route path="parties/new" element={<LegacyPartiesRedirect />} />
          <Route path="settings/account" element={<AccountSettings />} />
          <Route path="settings/invoice" element={<InvoiceSettings />} />
          <Route path="settings/invoice/customise" element={<WebInvoiceCustomizePage />} />
          <Route path="settings/invoice-settings" element={<Navigate to="/app/settings/invoice" replace />} />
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
