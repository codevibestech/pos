import { Button } from "./Button.tsx";
import { PendingButton } from './AsyncState.tsx';
import type { ReactNode } from "react";
import { Modal } from "./Modal.tsx";

export function ConfirmationDialog({ title, description, icon, confirmLabel, cancelLabel = 'Cancel', pending = false, onClose, onConfirm }: {
  title: string;
  description: string;
  icon?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  pending?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return <Modal title={title} onClose={onClose} className="confirmation-dialog">
    {icon && <div className="confirmation-dialog-icon" aria-hidden="true">{icon}</div>}
    <p>{description}</p>
    <div className="confirmation-dialog-actions"><Button type="button" disabled={pending} onClick={onClose}>{cancelLabel}</Button><PendingButton type="button" pending={pending} onClick={onConfirm}>{confirmLabel}</PendingButton></div>
  </Modal>;
}
