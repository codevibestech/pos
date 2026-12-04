import { IconButton } from "./Button.tsx";
import { useEffect, useRef } from "react";
import { CircleAlert, CircleCheck, TriangleAlert, X } from "lucide-react";
import { useToastStore, type ToastKind } from "../store/toastStore.ts";

const kindStyles: Record<ToastKind, { icon: typeof CircleCheck; iconClass: string }> = {
  success: { icon: CircleCheck, iconClass: "text-primary" },
  error: { icon: CircleAlert, iconClass: "text-danger-border" },
  warning: { icon: TriangleAlert, iconClass: "text-warning" },
};

function ToastList() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  return (
    <>
      {toasts.map(({ id, kind, message }) => {
        const { icon: Icon, iconClass } = kindStyles[kind];
        return (
          <div
            key={id}
            role={kind === "success" ? "status" : "alert"}
            className="toast pointer-events-auto flex w-full max-w-[min(92vw,26rem)] items-center gap-3 rounded-[10px] bg-ink px-4 py-3 text-sm font-medium text-white shadow-2xl"
          >
            <Icon className={`size-5 shrink-0 ${iconClass}`} />
            <span className="flex-1">{message}</span>
            <IconButton
              type="button"
              onClick={() => dismiss(id)}
              aria-label="Dismiss"
              className="-mr-1 grid size-6 shrink-0 place-items-center rounded text-white/60 transition hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" />
            </IconButton>
          </div>
        );
      })}
    </>
  );
}

interface ToasterProps {
  /**
   * Render inside an open modal instead of the page-level popover layer.
   * A modal <dialog> out-ranks a popover for hit-testing, so a page-level toast
   * shown over one is visible but not clickable — its clicks land on the dialog.
   * Exactly one outlet is live at a time.
   */
  inModal?: boolean;
}

export function Toaster({ inModal = false }: ToasterProps) {
  const toasts = useToastStore((state) => state.toasts);
  const modalOpen = useToastStore((state) => state.modalOpen);
  const layerRef = useRef<HTMLDivElement>(null);
  const active = inModal ? modalOpen : !modalOpen;

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    if (active && toasts.length > 0) layer.showPopover();
    else layer.hidePopover();
  }, [active, toasts.length]);

  if (!active) return null;

  // Always pinned to the top of the viewport, centred, so the position never moves
  // between the page-level outlet and a modal's own outlet. Centring also keeps it
  // clear of the drawer's close button in the top-right corner.
  const stackClass =
    "pointer-events-none fixed inset-x-0 top-0 z-10 m-0 flex h-fit w-full max-w-none flex-col items-center gap-2 border-0 bg-transparent p-4";

  if (inModal)
    return (
      <div className={stackClass}>
        <ToastList />
      </div>
    );

  return (
    <div ref={layerRef} popover="manual" className={stackClass}>
      <ToastList />
    </div>
  );
}
