/** One submission at a time; a failed platform operation must not accept a draft. */
export function createUIActionRunner(onPending: (pending: boolean) => void, onError: (error: unknown) => void) {
  let busy = false
  const acceptedDrafts = new WeakSet<object>()
  // A supplied immutable draft revision can succeed only once, even after the
  // pending operation finishes and before React closes or resets the form.
  return async (action: () => unknown | Promise<unknown>, draft?: object): Promise<boolean> => {
    if (busy || (draft !== undefined && acceptedDrafts.has(draft))) return false
    busy = true
    onPending(true)
    try {
      const accepted = (await action()) !== false
      if (accepted && draft !== undefined) acceptedDrafts.add(draft)
      return accepted
    } catch (error) {
      onError(error)
      return false
    } finally {
      busy = false
      onPending(false)
    }
  }
}
