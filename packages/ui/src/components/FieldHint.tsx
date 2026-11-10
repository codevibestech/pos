import { useId, type ReactNode } from 'react'
import { Info } from 'lucide-react'

export function FieldHint({ label, hint, children }: { label: string; hint?: string | undefined; children: ReactNode }) {
  const id = useId()
  if (!hint) return children

  return <div className="relative min-w-0">
    {children}
    <button type="button" aria-label={`About ${label}`} aria-describedby={id}
      className="peer absolute top-3 right-2 grid size-6 place-items-center rounded text-ink-muted hover:text-primary-deep focus-visible:outline-2 focus-visible:outline-primary">
      <Info size={15} aria-hidden="true" />
    </button>
    <span id={id} role="tooltip" className="pointer-events-none absolute top-9 right-2 z-10 hidden w-48 max-w-[calc(100%-1rem)] rounded-md bg-ink px-2.5 py-2 text-xs leading-relaxed text-white shadow-md peer-hover:block peer-focus:block">
      {hint}
    </span>
  </div>
}
