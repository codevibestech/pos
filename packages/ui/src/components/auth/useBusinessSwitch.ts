import { useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { SessionResponse } from '@pos/contracts'
import { useUIAction } from '../../hooks/useUIAction.ts'

/** Navigate first so existing dirty-form blockers run before rotating tenant context. */
export function useBusinessSwitch(
  readSession: () => Pick<SessionResponse, 'businessId' | 'businesses'> | null,
  switchBusiness: (id: string) => Promise<unknown>,
  reloadSession?: () => Promise<void>,
) {
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()
  const action = useUIAction()
  const attempted = useRef<string | null>(null)
  const target = new URLSearchParams(search).get('switchBusiness') || null
  const intent = useMemo(() => ({ target }), [target])
  useEffect(() => {
    if (!target) { attempted.current = null; return }
    if (attempted.current === target) return
    attempted.current = target

    const query = new URLSearchParams(search)
    query.delete('switchBusiness')
    const returnPath = pathname + (query.size ? '?' + query.toString() : '') + hash
    void action.run(async () => {
      let destination = returnPath
      try {
        const session = readSession()
        if (!session?.businesses.some(business => business.id === target)) {
          throw new Error('This business is not available in your current session. Sign in again to refresh access.')
        }
        if (session.businessId !== target) await switchBusiness(target)
        destination = '/app/dashboard'
      } finally {
        // Clear the request before reloading auth, which may remount the workspace.
        await navigate(destination, { replace: true })
        await reloadSession?.()
      }
    }, intent)
  }, [target, pathname, search, hash, navigate, action.run, intent, readSession, switchBusiness, reloadSession])

  const pending = target !== null || action.pending
  return {
    pending,
    select: (id: string) => {
      if (pending) return
      const query = new URLSearchParams(search)
      query.set('switchBusiness', id)
      void navigate(pathname + '?' + query.toString() + hash)
    },
  }
}
