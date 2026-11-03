import { useMemo, useState, type FocusEvent } from 'react'

type Issue = { path: (string | number)[]; message: string }
type Schema<T> = { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: { issues: Issue[] } } }

/** One schema, blur feedback, live correction and whole-draft submit validation. */
export function useFormValidation<T>(schema: Schema<T>, value: unknown, options?: { prefix?: string; extraErrors?: Readonly<Record<string, string>> }) {
  const [touched, setTouched] = useState<Set<string>>(() => new Set())
  const [submitted, setSubmitted] = useState(false)
  const result = useMemo(() => schema.safeParse(value), [schema, value])
  const failures: Record<string, string> = {}
  if (!result.success) for (const issue of result.error.issues) failures[issue.path.join('.')] ??= issue.message
  Object.assign(failures, options?.extraErrors)
  const prefix = options?.prefix ? `${options.prefix}.` : ''
  const errors = Object.fromEntries(Object.entries(failures).filter(([path]) => submitted || touched.has(path)).map(([path, message]) => [`${prefix}${path}`, message]))
  return {
    errors,
    onBlur: (event: FocusEvent<HTMLFormElement>) => {
      if (!(event.target instanceof HTMLElement)) return
      const name = event.target.getAttribute('name')
      if (name) setTouched((current) => new Set(current).add(prefix && name.startsWith(prefix) ? name.slice(prefix.length) : name))
    },
    validate: () => { setSubmitted(true); return result.success && !Object.keys(failures).length ? result.data : null },
    firstError: Object.keys(failures)[0],
    reset: () => { setTouched(new Set()); setSubmitted(false) },
  }
}
