import { useBeforeUnload, useBlocker } from 'react-router-dom'
import { ConfirmationDialog } from './ConfirmationDialog.tsx'

export function LeavePageConfirmation({ title, description, active = true }: { title: string; description: string; active?: boolean }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    active && (currentLocation.pathname !== nextLocation.pathname ||
    currentLocation.search !== nextLocation.search))
  useBeforeUnload(event => { if (active) { event.preventDefault(); event.returnValue = '' } })

  return blocker.state === 'blocked' ? <ConfirmationDialog
    title={title} description={description} cancelLabel="Stay" confirmLabel="Leave"
    onClose={blocker.reset} onConfirm={blocker.proceed}
  /> : null
}
