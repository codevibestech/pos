import { useState } from "react";
import { flushSync } from "react-dom";
import { UnsavedChangesDialog } from "../components/UnsavedChangesDialog.tsx";
import { useUIAction } from "./useUIAction.ts";

/** Shared Cancel/Close/Escape policy. Validation runs after the prompt closes. */
export function useUnsavedClose({ dirty, onClose, onSave, onDiscard, savingDisabled = false }: {
  dirty: boolean;
  onClose: () => void;
  onSave: () => boolean | Promise<boolean>;
  onDiscard?: () => void;
  savingDisabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const action = useUIAction();
  const requestClose = () => { if (action.pending) return; if (dirty) setOpen(true); else onClose(); };
  const confirmation = open ? <UnsavedChangesDialog onClose={() => setOpen(false)} savingDisabled={savingDisabled || action.pending}
    onDiscard={() => {
      // Remove the confirmation before closing its parent so both dialogs can restore focus.
      flushSync(() => setOpen(false));
      onDiscard?.();
      onClose();
    }}
    onSave={() => {
      setOpen(false);
      requestAnimationFrame(() => {
        void action.run(onSave).then((saved) => { if (saved) onClose(); });
      });
    }} /> : null;
  return { requestClose, confirmation, open };
}
