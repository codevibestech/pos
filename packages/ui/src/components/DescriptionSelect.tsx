import { useCallback, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useDropdownPopover } from "../hooks/useDropdownPopover.ts";

/** Select with explanatory option text; uses the shared dismissible top-layer menu. */
export function DescriptionSelect({ label, value, options, onChange, outlined = false, error }: {
  label: string;
  outlined?: boolean;
  error?: string | undefined;
  value: string;
  options: readonly { id: string; label: string; description?: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { rootRef, anchorRef, menuRef, position } = useDropdownPopover(open, close, 340);
  const selected = options.find((option) => option.id === value);
  const focusOption = (index: number) => requestAnimationFrame(() => document.getElementById(`${id}-${index}`)?.focus());
  return <div ref={rootRef} className="description-select">
    {outlined && <span className="outlined-field-caption" data-persistent>{label}</span>}
    <div ref={anchorRef}><button ref={triggerRef} type="button" aria-label={label} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((current) => !current)} onKeyDown={(event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(true); focusOption(Math.max(0, options.findIndex((option) => option.id === value))); }
    }}>{selected?.label ?? "Select"}<ChevronDown size={16} /></button></div>
    {error && <small id={`${id}-error`} className="text-danger" role="alert">{error}</small>}
    {open && <div ref={menuRef} id={id} popover="manual" role="listbox" aria-label={label} style={{ position: "fixed", margin: 0, overflowY: "auto", ...position }} className="description-select-options">
      {options.map((option, index) => <button key={option.id} id={`${id}-${index}`} type="button" role="option" aria-selected={value === option.id} onClick={() => { onChange(option.id); close(); triggerRef.current?.focus(); }} onKeyDown={(event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); focusOption((index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length); }
      }}><span>{option.label}</span>{option.description && <small>{option.description}</small>}</button>)}
    </div>}
  </div>;
}
