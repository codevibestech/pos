import { Button } from "../../../components/Button.tsx";
import { useCallback, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useDropdownPopover } from '../../../hooks/useDropdownPopover.ts'

export function InvoiceAssetSelect({ label, placeholder, value, options, onChange, createLabel, onCreate }: {
  label: string; placeholder: string; value: string | null; options: readonly { id: string; label: string }[];
  onChange: (id: string | null) => void; createLabel: string; onCreate: () => void
}) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const { rootRef, anchorRef, menuRef, position } = useDropdownPopover(open, close, 240)
  const id = useId()
  return <div ref={rootRef} className="invoice-asset-select"><label className="outlined-field-caption" htmlFor={id}>{label}</label><div ref={anchorRef}>
    <Button id={id} ref={buttonRef} type="button" className="invoice-asset-trigger" data-has-value={value !== null} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? `${id}-menu` : undefined} onClick={() => setOpen(!open)} onKeyDown={(event) => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); requestAnimationFrame(() => menuRef.current?.querySelector<HTMLElement>('button')?.focus()) } }}>{options.find((option) => option.id === value)?.label ?? <span className="invoice-asset-placeholder">{placeholder}</span>}<ChevronDown size={15} /></Button>
  </div>{open && <div ref={menuRef} popover="manual" id={`${id}-menu`} role="menu" aria-label={`${label} options`} className="invoice-asset-menu" style={{ position: 'fixed', margin: 0, ...position }} onKeyDown={(event) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
    buttons[index]?.focus()
  }}>
    {value && <Button type="button" role="menuitemradio" aria-checked={false} onClick={() => { onChange(null); close(); buttonRef.current?.focus() }}>None</Button>}
    {options.map((option) => <Button type="button" key={option.id} role="menuitemradio" aria-checked={value === option.id} onClick={() => { onChange(option.id); close(); buttonRef.current?.focus() }}>{option.label}</Button>)}
    <Button type="button" role="menuitem" className="invoice-asset-create" onClick={() => { close(); buttonRef.current?.focus(); onCreate() }}>+ {createLabel}</Button>
  </div>}</div>
}
