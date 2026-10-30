import type { ReactNode } from "react";
import { Modal } from "./Modal.tsx";

export function ConfirmationDialog({ title, description, icon, confirmLabel, onClose, onConfirm }: {
  title: string;
  description: string;
  icon?: ReactNode;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return <Modal title={title} onClose={onClose} className="confirmation-dialog">
    {icon && <div className="confirmation-dialog-icon" aria-hidden="true">{icon}</div>}
    <p>{description}</p>
    <div className="confirmation-dialog-actions"><button type="button" onClick={onClose}>Cancel</button><button type="button" onClick={onConfirm}>{confirmLabel}</button></div>
  </Modal>;
}
