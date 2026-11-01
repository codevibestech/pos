import { useRef, useState } from 'react'
import { toast } from '../store/toastStore.ts'
import { createUIActionRunner } from './uiActionRunner.ts'

/** Serialize UI submissions and retain drafts when an app callback fails. */
export function useUIAction() {
  const [pending, setPending] = useState(false)
  const runner = useRef<ReturnType<typeof createUIActionRunner> | null>(null)
  if (!runner.current) {
    runner.current = createUIActionRunner(setPending, (error) => {
      toast.error(error instanceof Error ? error.message : 'Could not complete this action. Please try again.')
    })
  }
  return { pending, run: runner.current }
}
