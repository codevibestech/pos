import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { IconButton } from "./Button.tsx";
import { DialogSurface } from "./DialogSurface.tsx";
import { Toaster } from "./Toaster.tsx";
import { openFormDialog } from "./openFormDialog.ts";
import { useToastStore } from "../store/toastStore.ts";

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Sticky strip pinned to the bottom edge — trust badges, actions. */
  footer?: ReactNode;
  widthClass?: string;
  dismissDisabled?: boolean;
  compact?: boolean;
}

/**
 * Right-side drawer built on native <dialog>, which gives us the focus trap,
 * Esc-to-close, background inerting and focus restore for free. See docs/rules.md.
 */
export function Drawer({ open, onClose, title, children, footer, widthClass = "w-full max-w-md", dismissDisabled = false, compact = false }: DrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const setModalOpen = useToastStore((state) => state.setModalOpen);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) openFormDialog(dialog);
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    setModalOpen(open);
    return () => setModalOpen(false);
  }, [open, setModalOpen]);

  return (
    <DialogSurface
      ref={dialogRef}
      titleId={titleId}
      onDismiss={onClose}
      dismissDisabled={dismissDisabled}
      onClose={() => { if (!dismissDisabled) onClose(); }}
      // Close only on a genuine backdrop click. Testing `event.target === dialog`
      // is not enough: anything painted over the dialog reports the dialog as the
      // target, so a click on an overlay would close the drawer underneath it.
      onClick={(event) => {
        if (event.target !== dialogRef.current) return;
        const { top, bottom, left, right } = event.currentTarget.getBoundingClientRect();
        const outside =
          event.clientY < top || event.clientY > bottom || event.clientX < left || event.clientX > right;
        if (outside && !dismissDisabled) onClose();
      }}
      className={`drawer my-0 mr-0 ml-auto h-dvh max-h-dvh ${widthClass} overflow-hidden border-0 bg-transparent p-0 text-ink-body`}
    >
      <div className="drawer-panel flex h-full flex-col bg-surface shadow-2xl">
        <header className={`pos-dialog-header flex justify-between gap-4 ${compact ? 'items-center border-b border-border px-4 py-2' : 'items-start px-6 pt-6 pb-4'}`}>
          <h2 id={titleId} className={`font-display text-ink ${compact ? 'text-base font-semibold' : 'text-xl font-bold'}`}>
            {title}
          </h2>
          <IconButton
            type="button"
            onClick={onClose}
            disabled={dismissDisabled}
            aria-label="Close"
            className={`grid size-9 shrink-0 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-sunken hover:text-ink focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary ${compact ? '' : '-mt-1'}`}
          >
            <X className="size-5" />
          </IconButton>
        </header>

        <div className={`flex-1 overflow-y-auto [scrollbar-gutter:stable] ${compact ? 'px-4 py-4' : 'px-6 pb-6'}`}>{children}</div>

        {footer && <div className="border-t border-border bg-surface-alt px-6 py-4">{footer}</div>}
      </div>

      <Toaster inModal />
    </DialogSurface>
  );
}
