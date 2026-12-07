import type { VoucherQuickSettingsDraft } from '@pos/contracts';
import { VoucherQuickSettings } from '../sales/VoucherQuickSettings.tsx';
import type { VoucherQuickSettingsSection } from '../sales/VoucherQuickSettingsPanels.tsx';
import type { WorkspaceUIAdapter } from '../WorkspaceContext.ts';

export function QuotationQuickSettings({ initial, initialSection = 'invoice', documentName = 'Quotation', partyWorkspace, onClose, onSave }: {
  initial: Omit<VoucherQuickSettingsDraft, 'partyFields'>;
  initialSection?: VoucherQuickSettingsSection;
  documentName?: 'Quotation' | 'Invoice' | 'Sales Return';
  partyWorkspace: Pick<WorkspaceUIAdapter, 'partySettings' | 'savePartySettings'>;
  onClose: () => void;
  onSave: (draft: VoucherQuickSettingsDraft) => void;
}) {
  const { partySettings, savePartySettings } = partyWorkspace;
  return <VoucherQuickSettings documentName={documentName} initialSection={initialSection} initial={{ ...initial, partyFields: partySettings.customFields }} onClose={onClose}
    onSave={async draft => {
      if (JSON.stringify(draft.partyFields) !== JSON.stringify(partySettings.customFields)) {
        if (await savePartySettings({ ...partySettings, customFields: draft.partyFields }) === false) return false;
      }
      onSave(draft);
      return true;
    }} />;
}
