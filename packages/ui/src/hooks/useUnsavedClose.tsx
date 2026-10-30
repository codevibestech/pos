import { useState } from "react";
import { UnsavedChangesDialog } from "../components/UnsavedChangesDialog.tsx";

/** Shared Cancel/Close/Escape policy. Validation runs after the prompt closes. */
export function useUnsavedClose({ dirty, onClose, onSave, onDiscard, savingDisabled = false }: {
  dirty: boolean;
  onClose: () => void;
  onSave: () => boolean;
  onDiscard?: () => void;
  savingDisabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const requestClose = () => { if (dirty) setOpen(true); else onClose(); };
  const confirmation = open ? <UnsavedChangesDialog onClose={() => setOpen(false)} savingDisabled={savingDisabled}
    onDiscard={() => { setOpen(false); onDiscard?.(); onClose(); }}
    onSave={() => { setOpen(false); requestAnimationFrame(() => { if (onSave()) onClose(); }); }} /> : null;
  return { requestClose, confirmation, open };
}
