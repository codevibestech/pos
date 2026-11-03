import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { UnsavedNavigation } from './UnsavedNavigation.tsx'

type Draft = { dirty: boolean; onSave: () => boolean | Promise<boolean>; onDiscard: () => void; savingDisabled?: boolean }
type Register = (id: string, draft: Draft | null) => void
const DraftContext = createContext<Register | null>(null)

/** One navigation blocker for a form and its nested dialogs. Save children first. */
export function UnsavedDraftScope({ children, ...draft }: Draft & { children: ReactNode }) {
  const parent = useContext(DraftContext)
  const id = useId()
  const latest = useRef(draft)
  const [entry] = useState<Draft>(() => ({
    get dirty() { return latest.current.dirty },
    get savingDisabled() { return latest.current.savingDisabled ?? false },
    onSave: () => latest.current.onSave(),
    onDiscard: () => latest.current.onDiscard(),
  }))
  const drafts = useRef(new Map<string, Draft>())
  const [, render] = useState(0)
  const [register] = useState<Register>(() => (key: string, value: Draft | null) => {
    if (value) drafts.current.set(key, value)
    else drafts.current.delete(key)
    render((version) => version + 1)
  })
  useLayoutEffect(() => { latest.current = draft })
  useLayoutEffect(() => {
    if (parent) parent(id, entry)
  }, [parent, id, entry, draft.dirty, draft.savingDisabled])
  useLayoutEffect(() => () => { parent?.(id, null) }, [parent, id])
  if (parent) return children
  const all = [draft, ...drafts.current.values()]
  const save = async () => {
    // Nested callbacks may update the parent draft or unmount a saved dialog.
    for (const key of [...drafts.current.keys()].reverse()) {
      const child = drafts.current.get(key)
      if (child?.dirty) { if (!await child.onSave()) return false }
      child?.onDiscard()
      // Commit child-triggered parent edits before reading its latest save callback.
      flushSync(() => render((version) => version + 1))
    }
    return !latest.current.dirty || await latest.current.onSave()
  }
  return <DraftContext.Provider value={register}>{children}<UnsavedNavigation
    dirty={all.some((entry) => entry.dirty)}
    savingDisabled={all.some((entry) => entry.savingDisabled)}
    onSave={save}
    onSaved={() => latest.current.onDiscard()}
    onDiscard={() => { for (const child of [...drafts.current.values()].reverse()) child.onDiscard(); latest.current.onDiscard() }}
  /></DraftContext.Provider>
}
