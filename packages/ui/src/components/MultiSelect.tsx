import { Button } from "./Button.tsx";
import { useCallback, useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useDropdownPopover } from "../hooks/useDropdownPopover.ts";
import { PopoverPanel } from "./PopoverPanel.tsx";
import { FormInput } from "./FormControls.tsx";

export function MultiSelect({ label, options, value, onChange, name, error }: {
  label: string;
  name?: string;
  error?: string | undefined;
  options: readonly { readonly id: string; readonly label: string }[];
  value: readonly string[];
  onChange: (value: string[]) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { rootRef, anchorRef, menuRef, position } = useDropdownPopover(open, close);
  return <div ref={rootRef} className="flex min-w-0 flex-col gap-1.5 text-xs text-ink-muted">
    <span id={`${id}-label`} className="outlined-field-caption" data-persistent>{label}</span>
    <div ref={anchorRef}><Button name={name} aria-invalid={Boolean(error)} type="button" aria-labelledby={`${id}-label`} aria-describedby={error ? `${id}-error` : undefined} aria-expanded={open} aria-controls={open ? `${id}-options` : undefined} onClick={() => setOpen((current) => !current)} className="flex h-9 w-full items-center justify-between gap-2 rounded border border-border-strong bg-white px-3 text-left text-xs text-ink-body focus-visible:outline-2 focus-visible:outline-primary aria-invalid:border-danger">
      <span className="truncate">{value.length ? options.filter((option) => value.includes(option.id)).map((option) => option.label).join(', ') : 'Select one or more'}</span><ChevronDown size={16} className="shrink-0" />
    </Button></div>
    {error && <p id={`${id}-error`} className="text-danger" role="alert">{error}</p>}
    {open && <PopoverPanel ref={menuRef} id={`${id}-options`} role="group" aria-labelledby={`${id}-label`} style={position} className="overflow-y-auto rounded border border-border-strong bg-white p-1 text-ink-body shadow-lg">
      {options.map((option) => <label key={option.id} className="flex cursor-pointer items-center gap-2.5 rounded px-3 py-2 text-xs hover:bg-primary-tint"><FormInput type="checkbox" className="size-4 shrink-0 accent-primary" checked={value.includes(option.id)} onChange={(event) => onChange(event.target.checked ? [...value, option.id] : value.filter((id) => id !== option.id))} />{option.label}</label>)}
    </PopoverPanel>}
  </div>;
}
