import { IconButton } from "./Button.tsx";
import { useId, type ReactNode } from 'react'
import { Info } from 'lucide-react'

const inlineHintPosition = { above: 'bottom-full right-0', below: 'top-full right-0' };

export function FieldHint({ label, hint, children, inline = false, aboveField = false, position = "below" }: {
  label: string; hint?: string | undefined; children: ReactNode; inline?: boolean; aboveField?: boolean; position?: "above" | "below"
}) {
  const id = useId()
  if (!hint) return children

  if (aboveField) return <div className="group/field-hint relative min-w-0 rounded focus-visible:outline-2 focus-visible:outline-primary"
    tabIndex={0} role="group" aria-label={label} aria-describedby={id}>
    {children}
    <span id={id} role="tooltip"
      className="pointer-events-none absolute bottom-full left-0 z-10 mb-1 hidden w-56 max-w-full rounded-md bg-ink px-2.5 py-2 text-xs leading-relaxed text-white shadow-md after:absolute after:top-full after:left-3 after:border-x-5 after:border-t-5 after:border-x-transparent after:border-t-ink group-hover/field-hint:block group-focus-visible/field-hint:block">
      {hint}
    </span>
  </div>

  return <div className={inline ? 'relative inline-flex max-w-full items-center gap-1' : 'relative min-w-0'}>
    {children}
    <IconButton type="button" aria-label={`About ${label}`} aria-describedby={id}
      className={`peer grid size-6 shrink-0 place-items-center rounded text-ink-muted hover:text-primary-deep focus-visible:outline-2 focus-visible:outline-primary ${inline ? '' : 'absolute top-3 right-2'}`}>
      <Info size={15} aria-hidden="true" />
    </IconButton>
    <span id={id} role="tooltip" className={`pointer-events-none absolute z-10 hidden w-52 max-w-full rounded-md bg-ink px-2.5 py-2 text-xs leading-relaxed text-white shadow-md peer-hover:block peer-focus:block ${inline ? inlineHintPosition[position] : 'top-9 right-2'}`}>
      {hint}
    </span>
  </div>
}
