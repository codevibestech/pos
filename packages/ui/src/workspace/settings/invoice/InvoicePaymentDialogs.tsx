import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { BankAccountDraftDialog } from "../../../components/BankAccountDraftDialog.tsx";
import { useWorkspaceUI } from "../../useWorkspaceUI.ts";

export function InvoiceBankAccountDialog({
  onCreated,
  onClose,
}: {
  onCreated: (id: string) => void;
  onClose: () => void;
}) {
  const adapter = useWorkspaceUI();
  const [id] = useState(uuidv7);
  return (
    <BankAccountDraftDialog
      onClose={onClose}
      onSave={async (value) => {
        const saved = await adapter.createInvoiceBankAccount(id, value);
        if (saved !== false) onCreated(id);
        return saved;
      }}
    />
  );
}
