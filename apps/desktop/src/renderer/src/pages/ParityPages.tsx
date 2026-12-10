import { useMemo } from 'react'
import { useAuth } from '@pos/ui/auth'
import { ConnectedCashBankView, ExpensesView, type CashBankWorkspace, InvoiceSettingsView, StaffAttendanceView } from '@pos/ui'
import { LowStockSummaryView } from '@pos/ui/inventory'
import { ConnectedBarcodePrinting, ConnectedPrintSettings } from '@pos/ui/printing-workspace'
import { createCashBankWorkspaceClient, createInventoryWorkspaceRequest, createPartyWorkspaceClient, createStaffWorkspaceClient, readBarcodePreferences as readBarcodePrintSettings, saveBarcodePreferences as saveBarcodePrintSettings } from '@pos/api-client'
import { WORKSPACE_ITEMS_PATH } from '@pos/contracts'
import { desktopAuth } from '../platform/auth'
import { desktopFinancial } from '../platform/financial'

/** Cash & Bank from the local workspace: balances work offline and entries queue as uploads. */
export function DesktopCashBank() {
  const { context, canWrite } = useAuth()
  const userId = context?.userId, businessId = context?.businessId, role = context?.role
  const workspace = useMemo<CashBankWorkspace | null>(() => {
    if (!userId || !businessId) return null
    const scope = { userId, businessId }
    return {
      scope: userId + ':' + businessId,
      // The signed offline grant carries Cash & Bank access for owners only.
      owner: role === 'owner' && canWrite,
      client: createCashBankWorkspaceClient((operation, args) => desktopAuth.cashBankRequest({ scope, operation, args })),
      loadBanks: async () => (await desktopFinancial(scope).banks()).bankAccounts,
    }
  }, [userId, businessId, role, canWrite])
  return workspace && <ConnectedCashBankView key={workspace.scope} workspace={workspace} />
}
export function DesktopInvoiceSettings({ customize = false }: { customize?: boolean }) { const { context } = useAuth(); return <InvoiceSettingsView key={context?.userId + ':' + context?.businessId} customize={customize} /> }
export function DesktopExpenses() {
  const { context } = useAuth(); if (!context?.businessId) return null;
  const scope = { userId: context.userId, businessId: context.businessId };
  const parties = createPartyWorkspaceClient((operation, args) => desktopAuth.partyRequest(scope, operation, args));
  const financial = desktopFinancial(scope); // local bank metadata (DWP-019), works offline
  return <ExpensesView key={scope.userId + ':' + scope.businessId} scope={scope.userId + ':' + scope.businessId} loadParties={parties.list} loadBankAccounts={async () => (await financial.banks()).bankAccounts} />;
}
/** Staff reads and writes use the local workspace and upload through the sync queue (DWP-030). */
export function DesktopStaff() {
  const { context } = useAuth(); if (!context?.businessId) return null;
  const local = { userId: context.userId, businessId: context.businessId };
  const client = createStaffWorkspaceClient((operation, args) => desktopAuth.staffRequest({ scope: local, operation, args }));
  const scope = local.userId + ':' + local.businessId;
  return <StaffAttendanceView key={scope} integration={{ scope, read: work => work(client), write: work => work(client) }} />;
}
export function DesktopLowStock() {
  const { context } = useAuth(); if (!context?.businessId) return null;
  return <LowStockSummaryView userId={context.userId} businessId={context.businessId} request={desktopAuth.inventoryRequest} itemsHref={WORKSPACE_ITEMS_PATH} />;
}
export function DesktopPrinting({ settings = false }: { settings?: boolean }) {
  const { context, session } = useAuth(); if (!context?.businessId) return null;
  const scope = { userId: context.userId, businessId: context.businessId };
  const request = createInventoryWorkspaceRequest((operation, args) => desktopAuth.inventoryRequest(scope, operation, args));
  const businessName = session?.businesses.find(row => row.id === scope.businessId)?.name ?? 'My Business';
  const saved = readBarcodePrintSettings(localStorage, scope.businessId, scope.userId);
  return settings ? <ConnectedPrintSettings key={scope.userId + ':' + scope.businessId} {...scope} businessName={businessName} initial={saved}
    loadSettings={async () => (await request('itemSettings')).itemSettings} save={value => saveBarcodePrintSettings(localStorage, scope.businessId, value, scope.userId)} />
    : <ConnectedBarcodePrinting {...scope} businessName={businessName} settings={saved} itemsPath={WORKSPACE_ITEMS_PATH} loadItems={async () => (await request('listItems')).items} />;
}
