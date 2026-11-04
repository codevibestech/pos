import { useState } from 'react'
import type { InvoiceDesignerSettings } from '@pos/contracts'

/** Immutable revisions double as stable save intents. History belongs to this scope only. */
export function useInvoiceSettingsDraft(initial: InvoiceDesignerSettings) {
  const [baseline, setBaseline] = useState(initial)
  const [history, setHistory] = useState({ past: [] as InvoiceDesignerSettings[], present: initial, future: [] as InvoiceDesignerSettings[] })
  const edit = (next: InvoiceDesignerSettings) => setHistory((state) => JSON.stringify(state.present) === JSON.stringify(next) ? state : ({ past: [...state.past.slice(-49), state.present], present: next, future: [] }))
  return {
    draft: history.present, dirty: JSON.stringify(history.present) !== JSON.stringify(baseline), edit,
    canUndo: history.past.length > 0, canRedo: history.future.length > 0,
    undo: () => setHistory((s) => s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1]!, future: [s.present, ...s.future] } : s),
    redo: () => setHistory((s) => s.future.length ? { past: [...s.past, s.present], present: s.future[0]!, future: s.future.slice(1) } : s),
    discard: () => setHistory({ past: [], present: baseline, future: [] }),
    accept: (value: InvoiceDesignerSettings) => { setBaseline(value); setHistory({ past: [], present: value, future: [] }) },
  }
}
