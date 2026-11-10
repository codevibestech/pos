import { useMemo, useState } from 'react'

type Issue = { path: (string | number)[]; message: string }
type Schema<T> = { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: { issues: Issue[] } } }

/** One schema, submit-time feedback and live correction after submission. */
export function useFormValidation<T>(schema: Schema<T>, value: unknown, options?: { prefix?: string; extraErrors?: Readonly<Record<string, string>> }) {
  const [submitted, setSubmitted] = useState(false)
  const result = useMemo(() => schema.safeParse(value), [schema, value])
  const failures: Record<string, string> = {}
  if (!result.success) for (const issue of result.error.issues) failures[issue.path.join('.')] ??= issue.message
  Object.assign(failures, options?.extraErrors)
  const prefix = options?.prefix ? `${options.prefix}.` : ''
  const errors = submitted ? Object.fromEntries(Object.entries(failures).map(([path, message]) => [`${prefix}${path}`, message])) : {}
  return {
    errors,
    validate: () => { setSubmitted(true); return result.success && !Object.keys(failures).length ? result.data : null },
    firstError: Object.keys(failures)[0],
    reset: () => setSubmitted(false),
  }
}
