import { useNavigate } from 'react-router-dom'
import { LogOut, Store } from 'lucide-react'
import { useAppStore } from '../store/appStore'
import { toast } from '../store/toastStore'
import { BRAND } from '../config'

export default function Dashboard() {
  const navigate = useNavigate()
  const currentUser = useAppStore((state) => state.currentUser)
  const setCurrentUser = useAppStore((state) => state.setCurrentUser)

  const logout = () => {
    setCurrentUser(null)
    toast.success('Logged out')
    navigate('/')
  }

  return (
    <div className="min-h-dvh bg-bg text-ink-body">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-primary text-white">
              <Store className="size-5" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-ink">{BRAND}</span>
          </div>

          <div className="flex items-center gap-3">
            {currentUser && (
              <span className="hidden rounded-xl bg-primary-tint px-3 py-2 text-sm font-semibold text-primary-deep sm:inline">
                {currentUser.phone}
              </span>
            )}
            <button
              type="button"
              onClick={logout}
              className="flex cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink-body transition hover:border-border-heavy hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <LogOut className="size-4" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Dashboard</h1>
        <p className="mt-1.5 text-sm text-ink-muted">Nothing here yet — the POS screens land next.</p>
      </main>
    </div>
  )
}
