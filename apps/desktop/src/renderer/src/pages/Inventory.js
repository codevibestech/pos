import { jsx as _jsx } from "react/jsx-runtime";
import { InventoryWorkspaceView } from '@pos/ui/inventory';
import { useAuth } from '@pos/ui/auth';
import { desktopAuth } from '../platform/auth';
export default function Inventory({ showGodowns = false }) {
    const { context, session } = useAuth();
    if (!context?.businessId)
        return _jsx("p", { className: "p-6", children: "Select a business to view inventory." });
    const { userId, businessId, role } = context;
    const businessName = session?.businesses.find(row => row.id === businessId)?.name ?? 'My Business';
    return _jsx(InventoryWorkspaceView, { userId: userId, businessId: businessId, businessName: businessName, canWrite: role === 'owner', showGodowns: showGodowns, request: desktopAuth.inventoryRequest }, userId + ':' + businessId + ':' + showGodowns);
}
