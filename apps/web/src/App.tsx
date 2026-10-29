import { Route, Routes } from 'react-router-dom'
import { Toaster } from '@pos/ui'
import AppLayout from './components/layout/AppLayout'
import CreateAccount from './pages/CreateAccount'
import Dashboard from './pages/Dashboard'
import Landing from './pages/Landing'
import CompanySettings from './pages/settings/CompanySettings'

function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/create-account" element={<CreateAccount />} />
        <Route path="/app" element={<AppLayout />}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="settings/company" element={<CompanySettings />} />
          <Route path="*" element={null} />
        </Route>
      </Routes>
      <Toaster />
    </>
  )
}

export default App
