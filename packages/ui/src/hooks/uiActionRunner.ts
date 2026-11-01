/** One submission at a time; a failed platform operation must not accept a draft. */
export function createUIActionRunner(onPending: (pending: boolean) => void, onError: (error: unknown) => void) {
  let busy = false
  return async (action: () => unknown | Promise<unknown>): Promise<boolean> => {
    if (busy) return false
    busy = true
    onPending(true)
    try {
      return (await action()) !== false
    } catch (error) {
      onError(error)
      return false
    } finally {
      busy = false
      onPending(false)
    }
  }
}
