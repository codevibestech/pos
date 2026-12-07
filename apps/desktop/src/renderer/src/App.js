import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from '@pos/ui';
import { AuthGate } from '@pos/ui/auth';
import { InventoryReportPending } from '@pos/ui/inventory';
import AppLayout from './components/layout/AppLayout';
import CreateAccount from './pages/CreateAccount';
import Dashboard from './pages/Dashboard';
import Inventory from './pages/Inventory';
import Parties, { PartyDetails } from './pages/Parties';
import Landing from './pages/Landing';
import CompanySettings from './pages/settings/CompanySettings';
import AccountSettings from './pages/settings/AccountSettings';
import TallyExport from './pages/settings/TallyExport';
import ManageUsers from './pages/settings/ManageUsers';
import AuditVoucher from './pages/reports/AuditVoucher';
function ManageUsersRedirect() {
    const location = useLocation();
    return _jsx(Navigate, { to: '/app/settings/users' + location.search, replace: true });
}
function App() {
    return (_jsxs(_Fragment, { children: [_jsxs(Routes, { children: [_jsx(Route, { path: "/", element: _jsx(Landing, {}) }), _jsx(Route, { path: "/create-account", element: _jsx(CreateAccount, {}) }), _jsxs(Route, { path: "/app", element: _jsx(AuthGate, { children: _jsx(AppLayout, {}) }), children: [_jsx(Route, { path: "reports/audit-voucher/:activityId", element: _jsx(AuditVoucher, {}) }), _jsx(Route, { path: "dashboard", element: _jsx(Dashboard, {}) }), _jsx(Route, { path: "items", element: _jsx(Inventory, {}) }), _jsx(Route, { path: "items/godowns", element: _jsx(Inventory, { showGodowns: true }) }), _jsx(Route, { path: "reports/stock-summary", element: _jsx(InventoryReportPending, { backTo: "/app/items" }) }), _jsx(Route, { path: "reports/show", element: _jsx(InventoryReportPending, { backTo: "/app/items" }) }), _jsx(Route, { path: "parties", element: _jsx(Parties, {}) }), _jsx(Route, { path: "parties/new", element: _jsx(Parties, {}) }), _jsx(Route, { path: "parties/:partyId", element: _jsx(PartyDetails, {}) }), _jsx(Route, { path: "settings/account", element: _jsx(AccountSettings, {}) }), _jsx(Route, { path: "settings/company", element: _jsx(CompanySettings, {}) }), _jsx(Route, { path: "settings/tally-export", element: _jsx(TallyExport, {}) }), _jsx(Route, { path: "manage-users", element: _jsx(ManageUsersRedirect, {}) }), _jsx(Route, { path: "settings/users", element: _jsx(ManageUsers, {}) }), _jsx(Route, { path: "settings/user-management", element: _jsx(ManageUsersRedirect, {}) }), _jsx(Route, { path: "*", element: null })] })] }), _jsx(Toaster, {})] }));
}
export default App;
