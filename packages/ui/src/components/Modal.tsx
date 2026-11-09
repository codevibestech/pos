import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { openFormDialog } from "./openFormDialog.ts";

/** Mounted modal shell with native focus containment, Escape, and focus restoration. */
export function Modal({ title, onClose, children, className = "" }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog) openFormDialog(dialog);
    return () => { dialog?.close(); };
  }, []);
  return <dialog ref={ref} className={className} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header className="modal-header"><h2 id={titleId}>{title}</h2><button type="button" aria-label={`Close ${title.toLowerCase()}`} onClick={onClose}><X size={18} /></button></header>
    {children}
  </dialog>;
}
