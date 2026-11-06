import { useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast, useUIAction } from '@pos/ui'
import { readSession, sessionController } from './session'

/** Navigate first so existing dirty-form blockers run before rotating tenant context. */
export function useBusinessSwitch() {
  const location = useLocation()
  const navigate = useNavigate()
  const action = useUIAction()
  const attempted = useRef<string | null>(null)
  const target = new URLSearchParams(location.search).get('switchBusiness') || null
  const intent = useMemo(() => ({ target }), [target])
  useEffect(() => {
    if (!target) { attempted.current = null; return }
    if (attempted.current === target) return
    attempted.current = target
    const clean = new URLSearchParams(location.search)
    clean.delete('switchBusiness')
    const returnPath = location.pathname + (clean.size ? '?' + clean.toString() : '') + location.hash
    void action.run(async () => {
      const session = readSession()
      if (!session?.businesses.some(business => business.id === target)) {
        throw new Error('This business is not available in your current session. Sign in again to refresh access.')
      }
      if (session.businessId !== target) await sessionController.switchBusiness(target)
      return true
    }, intent).then(success => {
      void navigate(success ? '/app/dashboard' : returnPath, { replace: true })
    }).catch(() => { toast.error('Could not finish business switching. Please retry.'); void navigate(returnPath, { replace: true }) })
  }, [target, location.pathname, location.search, location.hash, navigate, action.run, intent])
  return {
    pending: target !== null || action.pending,
    select: (id: string) => {
      const query = new URLSearchParams(location.search)
      query.set('switchBusiness', id)
      void navigate(location.pathname + '?' + query.toString() + location.hash)
    },
  }
}
