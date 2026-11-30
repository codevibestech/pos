import type { AccountContext } from '@pos/contracts'
import type { createApiClient } from './index.ts'

type Api = ReturnType<typeof createApiClient>
type Scope = Pick<AccountContext, 'userId'> & { businessId: NonNullable<AccountContext['businessId']> }
type Work<T> = (api: Api, identity: AccountContext) => Promise<T>
type Runner = <T>(scope: Scope, work: Work<T>) => Promise<T>

/** Same-turn, same-scope read batching. Never retains an identity or a response.
 * The runner holds the session lock until every callback has settled.
 * Only read-only callbacks belong here; mutations use the runner directly.
 */
export function createBusinessReadBatch(run: Runner) {
  type Entry = { work: Work<unknown>; resolve: (value: unknown) => void; reject: (error: unknown) => void }
  const pending = new Map<string, { scope: Scope; entries: Entry[] }>()
  const flush = () => {
    const batches = [...pending.values()]
    pending.clear()
    for (const { scope, entries } of batches) {
      void run(scope, async (api, identity) => {
        // Deliver fast reads immediately so a slow sibling cannot block its UI.
        // Keep the runner/lock alive until even the slow or failed reads settle.
        await Promise.allSettled(entries.map(async entry => {
          try { entry.resolve(await entry.work(api, identity)) }
          catch (error) { entry.reject(error) }
        }))
      }).catch(error => { for (const entry of entries) entry.reject(error) })
    }
  }
  const read = <T>(scope: Scope, work: Work<T>): Promise<T> => new Promise((resolve, reject) => {
    const key = JSON.stringify([scope.userId, scope.businessId])
    let batch = pending.get(key)
    if (!batch) {
      batch = { scope: { ...scope }, entries: [] }
      pending.set(key, batch)
      queueMicrotask(flush)
    }
    batch.entries.push({ work, resolve: value => resolve(value as T), reject })
  })
  return { read, flush }
}
