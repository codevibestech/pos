import { defaultVoucherQuickPreferences } from '@pos/contracts';
import { useWorkspaceUI } from '../useWorkspaceUI.ts';
import { VoucherQuickSettings } from './VoucherQuickSettings.tsx';
import type { VoucherQuickSettingsSection } from './VoucherQuickSettingsPanels.tsx';

export type InvoiceQuickSettingsSection = VoucherQuickSettingsSection;

export function InvoiceQuickSettings({ initialSection = 'invoice', showPurchasePrice = false, documentName = 'Invoice', onClose }: {
  documentName?: 'Invoice' | 'Purchase Invoice'
  initialSection?: InvoiceQuickSettingsSection;
  showPurchasePrice?: boolean;
  onClose: () => void;
}) {
  const { partySettings } = useWorkspaceUI();
  return <VoucherQuickSettings documentName={documentName} initialSection={initialSection} showPurchasePrice={showPurchasePrice}
    initial={{ ...defaultVoucherQuickPreferences, partyFields: partySettings.customFields }} onClose={onClose} />;
}
