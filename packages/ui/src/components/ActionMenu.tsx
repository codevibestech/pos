import { Button } from "./Button.tsx";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { MoreVertical } from "lucide-react";
import { Link } from "react-router-dom";
import { useDropdownPopover } from "../hooks/useDropdownPopover.ts";
import { FieldHint } from "./FieldHint.tsx";
import { PopoverPanel } from "./PopoverPanel.tsx";

export type ActionMenuItem = { label: string; icon?: ReactNode; danger?: boolean; disabledReason?: string | undefined } & (
  | { to: string; state?: unknown }
  | { to?: never; onClick: () => void; disabled?: boolean | undefined }
  | { to?: never; onClick?: never; disabled: true }
);

export function ActionMenu({
  label,
  title,
  actions,
  children,
  trigger,
  triggerClassName,
  menuWidth = 150,
  menuHeight = 176,
  menuClassName = "",
  align = "end",
  pending = false,
}: {
  label: string;
  title?: string;
  trigger?: ReactNode;
  triggerClassName?: string;
  menuWidth?: number;
  menuHeight?: number;
  menuClassName?: string;
  align?: "start" | "end";
  pending?: boolean;
} & ({ actions: readonly ActionMenuItem[]; children?: never } | { actions?: never; children: ReactNode })) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { rootRef, anchorRef, menuRef, position } = useDropdownPopover(open, close, menuHeight, 0, { width: menuWidth, align });
  const choose = () => {
    close();
    triggerRef.current?.focus({ preventScroll: true });
  };
  return (
    <div ref={rootRef} className="inline-flex text-xs">
      <div ref={anchorRef}>
        <Button
          ref={triggerRef}
          pending={pending}
          type="button"
          aria-label={label}
          title={title ?? label}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          className={
            triggerClassName ??
            "grid size-8 cursor-pointer place-items-center rounded text-ink-muted hover:bg-bg focus-visible:outline-2 focus-visible:outline-primary"
          }
          onClick={() => setOpen((current) => !current)}
        >
          {trigger ?? <MoreVertical size={18} />}
        </Button>
      </div>
      {open && (
        <PopoverPanel
          ref={menuRef}
          id={id}
          role="group"
          aria-label={label + " options"}
          style={{ ...position, width: position.width || menuWidth, maxWidth: "calc(100vw - 16px)" }}
          className={`action-menu-options rounded border border-border-strong bg-white p-1 text-ink-body shadow-lg ${menuClassName}`}
        >
          {children}
          {actions?.map((action, index) => {
            const className = `action-menu-item flex w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-left text-xs hover:bg-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 ${action.danger ? "text-danger" : ""}`;
            const content = <>
              {action.icon && <span className="shrink-0" aria-hidden="true">{action.icon}</span>}
              <span>{action.label}</span>
            </>;
            if (action.to !== undefined) return <Link key={action.label} to={action.to} state={action.state} className={className} onClick={choose}>{content}</Link>;
            return <FieldHint key={action.label} label={action.label} hint={action.disabledReason} inline
              position={index > 0 && index === actions.length - 1 ? "above" : "below"}>
              <Button type="button" className={className} disabled={action.disabled || Boolean(action.disabledReason)}
                aria-description={action.disabledReason} onClick={() => { choose(); action.onClick?.(); }}>
                {content}
              </Button>
            </FieldHint>;
          })}
        </PopoverPanel>
      )}
    </div>
  );
}
