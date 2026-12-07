import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { IconButton } from "./Button.tsx";
import { DialogSurface } from "./DialogSurface.tsx";
import { openFormDialog } from "./openFormDialog.ts";

/** Mounted modal shell with native focus containment, Escape, and focus restoration. */
export function Modal({ title, onClose, children, className = "pos-modal" }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog) openFormDialog(dialog);
    // Close while still connected so the browser can return focus to the trigger.
    return () => { dialog?.close(); };
  }, []);
  return <DialogSurface ref={ref} className={className} titleId={titleId} onDismiss={onClose}>
    <header className="modal-header"><h2 id={titleId}>{title}</h2><IconButton type="button" aria-label={`Close ${title.toLowerCase()}`} onClick={onClose}><X size={18} /></IconButton></header>
    {children}
  </DialogSurface>;
}
