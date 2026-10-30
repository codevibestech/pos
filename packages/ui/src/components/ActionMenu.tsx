import { useCallback, useId, useState } from "react";
import { MoreVertical } from "lucide-react";
import { useDropdownPopover } from "../hooks/useDropdownPopover.ts";

export function ActionMenu({ label, actions }: {
  label: string;
  actions: readonly { label: string; onClick: () => void; danger?: boolean }[];
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { rootRef, anchorRef, menuRef, position } = useDropdownPopover(open, close);
  return <div ref={rootRef} className="inline-flex text-xs">
    <div ref={anchorRef}><button type="button" aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined} className="grid size-8 cursor-pointer place-items-center rounded text-ink-muted hover:bg-bg focus-visible:outline-2 focus-visible:outline-primary" onClick={() => setOpen((current) => !current)}><MoreVertical size={18} /></button></div>
    {open && <div ref={menuRef} id={id} popover="manual" style={{ position: "fixed", margin: 0, overflowY: "auto", ...position, left: Math.max(8, position.left + position.width - 150), width: 150 }} className="rounded border border-border-strong bg-white p-1 text-ink-body shadow-lg">
      {actions.map((action) => <button key={action.label} type="button" className={`block w-full cursor-pointer rounded px-3 py-2 text-left text-xs hover:bg-bg focus-visible:outline-2 focus-visible:outline-primary ${action.danger ? "text-danger" : ""}`} onClick={() => { close(); action.onClick(); }}>{action.label}</button>)}
    </div>}
  </div>;
}
