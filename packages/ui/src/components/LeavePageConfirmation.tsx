import { useBeforeUnload, useBlocker } from 'react-router-dom'
import { ConfirmationDialog } from './ConfirmationDialog.tsx'

export function LeavePageConfirmation({ title, description }: { title: string; description: string }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    currentLocation.pathname !== nextLocation.pathname ||
    currentLocation.search !== nextLocation.search)
  useBeforeUnload(event => { event.preventDefault(); event.returnValue = '' })

  return blocker.state === 'blocked' ? <ConfirmationDialog
    title={title} description={description} cancelLabel="Stay" confirmLabel="Leave"
    onClose={blocker.reset} onConfirm={blocker.proceed}
  /> : null
}
