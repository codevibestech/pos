import { useCallback, useId, useState, type ReactNode } from "react";
import { MoreVertical } from "lucide-react";
import { useDropdownPopover } from "../hooks/useDropdownPopover.ts";
import { PendingButton } from "./AsyncState.tsx";

export function ActionMenu({
  label,
  actions,
  trigger,
  triggerClassName,
  menuWidth = 150,
  menuHeight = 176,
  menuClassName = "",
  pending = false,
}: {
  label: string;
  trigger?: ReactNode;
  triggerClassName?: string;
  menuWidth?: number;
  menuHeight?: number;
  menuClassName?: string;
  pending?: boolean;
  actions: readonly { label: string; onClick: () => void; danger?: boolean; icon?: ReactNode }[];
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { rootRef, anchorRef, menuRef, position } = useDropdownPopover(open, close, menuHeight);
  return (
    <div ref={rootRef} className="inline-flex text-xs">
      <div ref={anchorRef}>
        <PendingButton
          pending={pending}
          type="button"
          aria-label={label}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          className={
            triggerClassName ??
            "grid size-8 cursor-pointer place-items-center rounded text-ink-muted hover:bg-bg focus-visible:outline-2 focus-visible:outline-primary"
          }
          onClick={() => setOpen((current) => !current)}
        >
          {trigger ?? <MoreVertical size={18} />}
        </PendingButton>
      </div>
      {open && (
        <div
          ref={menuRef}
          id={id}
          popover="manual"
          style={{
            position: "fixed",
            margin: 0,
            overflowY: "auto",
            ...position,
            left: Math.max(8, position.left + position.width - menuWidth),
            width: menuWidth,
            maxWidth: "calc(100vw - 16px)",
          }}
          className={`action-menu-options rounded border border-border-strong bg-white p-1 text-ink-body shadow-lg ${menuClassName}`}
        >
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              className={`block w-full cursor-pointer rounded px-3 py-2 text-left text-xs hover:bg-bg focus-visible:outline-2 focus-visible:outline-primary ${action.danger ? "text-danger" : ""}`}
              onClick={() => {
                close();
                action.onClick();
              }}
            >
              {action.icon}
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
