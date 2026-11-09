export interface SidebarProps {
  currentUser: UserProfile | null
  businessLabel?: string
  businessSelection?: {
    selectedId: string | null
    options: readonly { id: string; name: string }[]
    pending: boolean
    onSelect: (id: string) => void
  }
  canCreateInvoice?: boolean
  availableCreatePaths?: readonly string[]
  pathname: string
  onNavigate: (path: string) => void
  onLogout: () => void
  onCreateInvoice: () => void
}
import { useRef, useState } from 'react'
import type { UserProfile } from '../../types.ts'
import { ArrowLeft, ChevronDown, ChevronRight, LogOut, Plus } from 'lucide-react'

import { CREATE_MENU, MAIN_NAV, SETTINGS_ENTRY, SETTINGS_NAV, type NavItem } from '../config/navigation.ts'

function ProfileBlock({ currentUser, businessLabel, businessSelection }: Pick<SidebarProps, 'currentUser' | 'businessLabel' | 'businessSelection'>) {
  const name = businessLabel ?? currentUser?.name ?? 'My Business'

  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white">
        {name.charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0">
        {businessSelection && businessSelection.options.length > 0 ? <select
          aria-label="Switch business" value={businessSelection.selectedId ?? ''}
          disabled={businessSelection.pending}
          className="w-full min-w-0 cursor-pointer rounded bg-transparent text-[13px] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-primary"
          onChange={event => businessSelection.onSelect(event.target.value)}>
          {!businessSelection.selectedId && <option value="" disabled>Select business</option>}
          {businessSelection.options.map(business => <option key={business.id} value={business.id}>{business.name}</option>)}
        </select> : <p className="truncate text-[13px] font-semibold text-ink">{name}</p>}
        {currentUser?.phone && <p className="truncate text-[11px] text-ink-muted">{currentUser.phone}</p>}
      </div>
    </div>
  )
}

export function MainSidebar({ currentUser, businessLabel, businessSelection, canCreateInvoice = true, availableCreatePaths, pathname, onNavigate: navigate, onCreateInvoice }: SidebarProps) {
  const navRef = useRef<HTMLDivElement>(null)
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const [showScrollHint, setShowScrollHint] = useState(true)

  const goTo = (item: NavItem) => {
    navigate(item.children?.[0]?.path ?? item.path)
  }

  const updateScrollHint = () => {
    const el = navRef.current
    if (!el) return
    setShowScrollHint(el.scrollTop + el.clientHeight < el.scrollHeight - 4)
  }

  const scrollToBottom = () => {
    navRef.current?.scrollTo({ top: navRef.current.scrollHeight, behavior: 'smooth' })
  }

  const setNavRef = (el: HTMLDivElement | null) => {
    navRef.current = el
    if (el) setShowScrollHint(el.scrollTop + el.clientHeight < el.scrollHeight - 4)
  }

  const goToCreate = (item: NavItem) => {
    navigate(item.path)
    setCreateMenuOpen(false)
  }

  return (
    <aside className="fixed top-2 bottom-2 left-2 z-10 flex w-56 flex-col overflow-hidden rounded-2xl border border-border bg-surface text-ink-body shadow-sm">
      <div className="relative border-b border-border px-3 py-3">
        <ProfileBlock currentUser={currentUser} {...(businessLabel !== undefined ? { businessLabel } : {})} {...(businessSelection ? { businessSelection } : {})} />

        <div className="mt-3 flex items-stretch rounded-[10px] bg-primary shadow-[0_8px_18px_-10px_rgba(0,166,81,0.8)]">
          <button
            type="button"
            onClick={onCreateInvoice}
            disabled={!canCreateInvoice}
            title={canCreateInvoice ? undefined : 'Invoice creation is not connected yet'}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-l-[10px] py-2 pl-3 text-[12px] font-semibold text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Plus className="size-3.5" />
            Create Sales Invoice
          </button>
          <button
            type="button"
            onClick={() => setCreateMenuOpen((open) => !open)}
            aria-label="More create actions"
            aria-expanded={createMenuOpen}
            className="flex cursor-pointer items-center justify-center rounded-r-[10px] border-l border-white/25 px-3 text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ChevronDown className={`size-3.5 transition-transform ${createMenuOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {createMenuOpen && (
          <div className="absolute inset-x-3 top-full z-20 mt-2 max-h-[calc(100dvh-13rem)] overflow-y-auto rounded-xl border border-border bg-white p-1.5 text-ink shadow-2xl">
            {CREATE_MENU.map((section, index) => (
              <div key={section.heading} className={index > 0 ? 'mt-1 border-t border-border pt-1' : ''}>
                {section.heading && (
                  <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-ink-faint uppercase">
                    {section.heading}
                  </p>
                )}
                {section.items.map((item) => {
                  const Icon = item.icon
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => goToCreate(item)}
                      disabled={availableCreatePaths !== undefined && !availableCreatePaths.includes(item.path)}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 disabled:cursor-not-allowed disabled:opacity-50 text-left text-[13px] font-medium text-primary-deep transition hover:bg-primary-tint focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <Icon className="size-4 shrink-0 text-ink-faint" />
                      {item.label}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      <div ref={setNavRef} onScroll={updateScrollHint} className="relative flex-1 overflow-y-auto py-2">
        {MAIN_NAV.map((section) => (
          <div key={section.heading} className="mb-1">
            {section.heading && (
              <p className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-ink-faint uppercase">
                {section.heading}
              </p>
            )}
            {section.items.map((item) => {
              const expanded = pathname.startsWith(item.path)
              const Icon = item.icon
              return (
                <div key={item.path}>
                  <button
                    type="button"
                    onClick={() => goTo(item)}
                    className={`mx-1.5 flex w-[calc(100%-0.75rem)] cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-[13px] font-medium transition focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary ${
                      expanded
                        ? item.children
                          ? 'bg-surface-sunken text-ink'
                          : 'bg-primary-tint text-primary-deep font-semibold'
                        : 'text-ink-body hover:bg-bg hover:text-ink'
                    }`}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.children && (
                      <ChevronRight
                        className={`size-3.5 shrink-0 transition-transform ${expanded ? 'rotate-90' : ''}`}
                      />
                    )}
                  </button>
                  {item.children && expanded && (
                    <div className="mt-0.5 flex flex-col gap-0.5">
                      {item.children.map((child) => {
                        const active = pathname === child.path
                        return (
                          <button
                            key={child.path}
                            type="button"
                            onClick={() => navigate(child.path)}
                            className={`mx-1.5 cursor-pointer rounded-[10px] py-1.5 pr-2.5 pl-8 text-left text-[13px] font-medium transition focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary ${
                              active
                                ? 'bg-primary-tint font-semibold text-primary-deep'
                                : 'text-ink-muted hover:bg-bg hover:text-ink'
                            }`}
                          >
                            {child.label}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ))}

        {showScrollHint && (
          <div className="sticky bottom-0 flex justify-center bg-gradient-to-t from-surface from-40% to-transparent pt-4 pb-1">
            <button
              type="button"
              onClick={scrollToBottom}
              className="flex cursor-pointer items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-[11px] font-medium text-ink-body shadow-sm transition hover:bg-bg focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary"
            >
              Scroll for more options
              <ChevronDown className="size-3" />
            </button>
          </div>
        )}
      </div>

      <div className="border-t border-border p-1.5">
        <button
          type="button"
          onClick={() => navigate(SETTINGS_ENTRY.path)}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-[13px] font-medium text-ink-body transition hover:bg-bg hover:text-ink focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary"
        >
          <SETTINGS_ENTRY.icon className="size-4 shrink-0" />
          {SETTINGS_ENTRY.label}
        </button>
      </div>
    </aside>
  )
}

export function SettingsSidebar({ currentUser, businessLabel, businessSelection, pathname, onNavigate: navigate, onLogout: logout }: SidebarProps) {

  return (
    <aside className="fixed top-2 bottom-2 left-2 z-10 flex w-56 flex-col overflow-hidden rounded-2xl border border-border bg-surface text-ink-body shadow-sm">
      <div className="border-b border-border px-3 py-3">
        <ProfileBlock currentUser={currentUser} {...(businessLabel !== undefined ? { businessLabel } : {})} {...(businessSelection ? { businessSelection } : {})} />
        <button
          type="button"
          onClick={() => navigate('/app/dashboard')}
          className="mt-3 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[13px] font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <ArrowLeft className="size-3.5" />
          Back to Dashboard
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-1.5">
        {SETTINGS_NAV.map((item) => {
          const active = pathname === item.path || (item.path === SETTINGS_ENTRY.path && pathname === '/app/settings/tally-export')
          const Icon = item.icon
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              className={`mx-1.5 my-0.5 flex w-[calc(100%-0.75rem)] cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left text-[13px] font-medium transition focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary ${
                active ? 'bg-primary-tint font-semibold text-primary-deep' : 'hover:bg-surface-sunken'
              }`}
            >
              <Icon className="size-4 shrink-0" />
              {item.label}
            </button>
          )
        })}
      </nav>

      <div className="border-t border-border p-1.5">
        <button
          type="button"
          onClick={logout}
          className="flex w-[calc(100%-0.75rem)] cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left text-[13px] font-medium text-danger transition hover:bg-danger-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
        >
          <LogOut className="size-4 shrink-0" />
          Logout
        </button>
      </div>
    </aside>
  )
}
