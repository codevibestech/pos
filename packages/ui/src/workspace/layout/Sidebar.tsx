import { Button, IconButton } from "../../components/Button.tsx";
import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
export interface SidebarProps {
  currentUser: UserProfile | null
  businessLabel?: string
  businessSelection?: {
    selectedId: string | null
    options: readonly { id: string; name: string }[]
    pending: boolean
    onSelect: (id: string) => void
  }
  businessSwitcherInFooter?: boolean
  canCreateInvoice?: boolean
  availableCreatePaths?: readonly string[]
  pathname: string
  onNavigate: (path: string) => void
  onLogout: () => void
  onCreateInvoice: () => void
}
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import type { UserProfile } from '../../types.ts'
import { Check, ChevronDown, ChevronRight, LogOut, Plus } from 'lucide-react'

import { useDropdownPopover } from '../../hooks/useDropdownPopover.ts'
import { PopoverPanel } from '../../components/PopoverPanel.tsx'
import { CREATE_BUSINESS_PATH, CREATE_MENU, MAIN_NAV, SETTINGS_ENTRY, SETTINGS_NAV, type NavItem } from '../config/navigation.ts'

export function ProfileBlock({ currentUser, businessLabel, businessSelection, onNavigate, settings = false, hideSettingsShortcut = false }: Pick<SidebarProps, 'currentUser' | 'businessLabel' | 'businessSelection' | 'onNavigate'> & { settings?: boolean; hideSettingsShortcut?: boolean }) {
  const selected = businessSelection?.options.find(business => business.id === businessSelection.selectedId)
  const name = selected?.name ?? businessLabel ?? currentUser?.name ?? 'My Business'
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const close = useCallback(() => setOpen(false), [])
  const { rootRef, anchorRef, menuRef, position } = useDropdownPopover(open, close, 400, 220)
  useLayoutEffect(() => {
    if (!open) return
    const panel = menuRef.current
    const firstChoice = panel?.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? panel?.querySelector('button')
    firstChoice?.focus()
  }, [open, menuRef])
  const identity = <>
    <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-lg text-xs font-semibold ${settings ? 'bg-primary-tint text-primary-deep' : 'bg-white/10 text-white ring-1 ring-white/15'}`}>{name.charAt(0).toUpperCase()}</span>
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className="truncate text-[13px] font-semibold leading-tight tracking-tight">{name}</span>
      {currentUser?.phone && <span className={`truncate text-[11px] ${settings ? 'text-ink-muted' : 'text-[#bac6d7]'}`}>{currentUser.phone}</span>}
    </span>
  </>
  const identityClass = 'flex min-w-0 flex-1 items-center gap-2 px-2 py-1 text-left'

  return (
    <div ref={rootRef}>
      <div ref={anchorRef} className={`workspace-business-card flex min-h-11 items-center gap-1 rounded-xl px-1 py-0.5 ${settings ? 'text-ink' : 'bg-[#0f172a] text-white'}`}>
        {businessSelection ? <Button type="button" title={name} aria-label={`Switch business: ${name}`}
          aria-expanded={open} aria-controls={open ? panelId : undefined} disabled={businessSelection.pending}
          onClick={() => setOpen(current => !current)}
          className={`${identityClass} cursor-pointer rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-inset disabled:cursor-wait ${settings ? 'hover:bg-bg focus-visible:outline-primary' : 'hover:bg-white/8 focus-visible:outline-white'}`}>
          {identity}
          <ChevronDown aria-hidden="true" className={`size-3 shrink-0 opacity-65 transition-transform ${open ? 'rotate-180' : ''}`} />
        </Button> : <div title={name} className={identityClass}>{identity}</div>}
        {!settings && !hideSettingsShortcut && <IconButton type="button" title="Manage Business" aria-label="Manage Business" onClick={() => { close(); onNavigate(SETTINGS_ENTRY.path) }}
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-white">
          <SETTINGS_ENTRY.icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
        </IconButton>}
      </div>
      {open && businessSelection && <PopoverPanel ref={menuRef} id={panelId} role="group" aria-label="Switch Business"
        style={{ ...position, overflowY: undefined }}
        className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface text-ink-body shadow-lg">
        <p className="shrink-0 px-3 pt-3 pb-1.5 text-[11px] font-semibold tracking-wide text-ink-muted">Switch Business</p>
        <div className="min-h-0 space-y-0.5 overflow-y-auto overscroll-contain px-1.5 pb-1.5">
          {businessSelection.options.map(business => {
            const active = business.id === businessSelection.selectedId
            return <Button key={business.id} type="button" aria-pressed={active} title={business.name}
              onClick={() => {
                close()
                anchorRef.current?.querySelector('button')?.focus()
                if (!active) businessSelection.onSelect(business.id)
              }}
              className={`flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary ${active ? 'bg-primary-tint font-semibold text-primary-deep' : 'hover:bg-bg'}`}>
              <span className="min-w-0 truncate">{business.name}</span>
              {active && <Check aria-hidden="true" className="size-4 shrink-0" />}
            </Button>
          })}
          {!businessSelection.options.length && <p className="py-2 text-xs text-ink-muted">No businesses yet.</p>}
        </div>
        <div className="shrink-0 border-t border-border p-1.5">
          <Button type="button" aria-label="+ Create New Business" onClick={() => { close(); onNavigate(CREATE_BUSINESS_PATH) }}
            className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-[13px] font-semibold text-primary-deep transition-colors hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary">
            <Plus aria-hidden="true" className="size-4" /> Create New Business
          </Button>
        </div>
      </PopoverPanel>}
    </div>
  )
}


/** Shared split action for the sidebar and horizontal workspace header. */
export function WorkspaceCreateAction({ canCreateInvoice = true, availableCreatePaths, onNavigate: navigate, onCreateInvoice }: Pick<SidebarProps, 'canCreateInvoice' | 'availableCreatePaths' | 'onNavigate' | 'onCreateInvoice'>) {
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const close = useCallback(() => setCreateMenuOpen(false), [])
  const { rootRef, anchorRef, menuRef, position } = useDropdownPopover(createMenuOpen, close, 400, 240)
  const goToCreate = (item: NavItem) => {
    close()
    navigate(item.path)
  }
  return <div ref={rootRef} className="workspace-create-root">
        <div ref={anchorRef} className="workspace-create-action mt-3 flex items-stretch rounded-[10px] bg-primary shadow-[0_8px_18px_-10px_rgba(0,166,81,0.8)]">
          <Button
            type="button"
            onClick={onCreateInvoice}
            disabled={!canCreateInvoice}
            title={canCreateInvoice ? undefined : 'Invoice creation is not connected yet'}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-l-[10px] py-2 pl-3 text-[12px] font-semibold text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Plus className="size-3.5" />
            Create Sales Invoice
          </Button>
          <IconButton
            type="button"
            onClick={() => setCreateMenuOpen((open) => !open)}
            aria-label="More create actions"
            aria-expanded={createMenuOpen}
            className="flex cursor-pointer items-center justify-center rounded-r-[10px] border-l border-white/25 px-3 text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ChevronDown className={`size-3.5 transition-transform ${createMenuOpen ? 'rotate-180' : ''}`} />
          </IconButton>
        </div>

        {createMenuOpen && (
          <PopoverPanel ref={menuRef} role="group" aria-label="Create actions" style={{ ...position, overflowY: undefined }} className="workspace-create-menu z-20 overflow-y-auto rounded-xl border border-border bg-white p-1.5 text-ink shadow-2xl">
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
                    <Button
                      key={item.path}
                      type="button"
                      onClick={() => goToCreate(item)}
                      disabled={availableCreatePaths !== undefined && !availableCreatePaths.includes(item.path)}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 disabled:cursor-not-allowed disabled:opacity-50 text-left text-[13px] font-medium text-primary-deep transition hover:bg-primary-tint focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <Icon className="size-4 shrink-0 text-ink-faint" />
                      {item.label}
                    </Button>
                  )
                })}
              </div>
            ))}
          </PopoverPanel>
        )}
  </div>
}

export function MainSidebar({ currentUser, businessLabel, businessSelection, businessSwitcherInFooter = false, canCreateInvoice = true, availableCreatePaths, pathname, onNavigate: navigate, onCreateInvoice }: SidebarProps) {
  const navRef = useRef<HTMLDivElement>(null)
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

  const businessProfile = <ProfileBlock currentUser={currentUser} onNavigate={navigate} hideSettingsShortcut={businessSwitcherInFooter} {...(businessLabel !== undefined ? { businessLabel } : {})} {...(businessSelection ? { businessSelection } : {})} />

  return (
    <aside className="workspace-sidebar fixed top-2 bottom-2 left-2 z-10 flex w-56 flex-col overflow-hidden rounded-2xl border border-border bg-surface text-ink-body shadow-sm">
      <div className="relative border-b border-border px-3 py-3">
        {!businessSwitcherInFooter && businessProfile}
        <WorkspaceCreateAction canCreateInvoice={canCreateInvoice} {...(availableCreatePaths ? { availableCreatePaths } : {})} onNavigate={navigate} onCreateInvoice={onCreateInvoice} />
      </div>

      <div ref={setNavRef} onScroll={updateScrollHint} className="workspace-sidebar-links relative flex-1 overflow-y-auto py-2">
        {MAIN_NAV.map((section) => (
          <div key={section.heading} className="mb-1">
            {section.heading && (
              <p className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-ink-faint uppercase">
                {section.heading}
              </p>
            )}
            {section.items.map((item) => {
              const expanded = pathname.startsWith(item.path) || item.children?.some(child => pathname === child.path) === true
              const Icon = item.icon
              return (
                <div key={item.path}>
                  <Button
                    type="button"
                    onClick={() => goTo(item)}
                    aria-current={!item.children && pathname === item.path ? 'page' : undefined}
                    aria-expanded={item.children ? expanded : undefined}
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
                  </Button>
                  {item.children && expanded && (
                    <div className="mt-0.5 flex flex-col gap-0.5">
                      {item.children.map((child) => {
                        const active = pathname === child.path
                        return (
                          <Button
                            key={child.path}
                            type="button"
                            onClick={() => navigate(child.path)}
                            aria-current={active ? 'page' : undefined}
                            className={`mx-1.5 cursor-pointer rounded-[10px] py-1.5 pr-2.5 pl-8 text-left text-[13px] font-medium transition focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary ${
                              active
                                ? 'bg-primary-tint font-semibold text-primary-deep'
                                : 'text-ink-muted hover:bg-bg hover:text-ink'
                            }`}
                          >
                            {child.label}
                          </Button>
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
            <Button
              type="button"
              onClick={scrollToBottom}
              className="flex cursor-pointer items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-[11px] font-medium text-ink-body shadow-sm transition hover:bg-bg focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary"
            >
              Scroll for more options
              <ChevronDown className="size-3" />
            </Button>
          </div>
        )}
      </div>

      <div className="border-t border-border p-1.5">
        <Button
          type="button"
          onClick={() => navigate(SETTINGS_ENTRY.path)}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-[13px] font-medium text-ink-body transition hover:bg-bg hover:text-ink focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary"
        >
          <SETTINGS_ENTRY.icon className="size-4 shrink-0" />
          {SETTINGS_ENTRY.label}
        </Button>
      </div>
      {businessSwitcherInFooter && <div className="workspace-business-footer border-t border-border">{businessProfile}</div>}
    </aside>
  )
}

export function SettingsSidebar({ currentUser, businessLabel, businessSelection, businessSwitcherInFooter = false, pathname, onNavigate: navigate, onLogout: logout }: SidebarProps) {
  const businessProfile = <ProfileBlock settings currentUser={currentUser} onNavigate={navigate} {...(businessLabel !== undefined ? { businessLabel } : {})} {...(businessSelection ? { businessSelection } : {})} />

  return (
    <aside className="workspace-sidebar fixed top-2 bottom-2 left-2 z-10 flex w-56 flex-col overflow-hidden rounded-2xl border border-border bg-surface text-ink-body shadow-sm">
      <div className="border-b border-border px-3 py-3">
        {!businessSwitcherInFooter && businessProfile}
        <WorkspaceBackButton
          className="workspace-back-action mt-3 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[13px] font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          label="Back to Dashboard"
          iconClassName="size-3.5"
          onBack={() => navigate('/app/dashboard')}
        >
          Back to Dashboard
        </WorkspaceBackButton>
      </div>

      <nav className="workspace-sidebar-links flex-1 overflow-y-auto py-1.5">
        {SETTINGS_NAV.map((item) => {
          const active = pathname === item.path || (item.path === SETTINGS_ENTRY.path && pathname === '/app/settings/tally-export')
          const Icon = item.icon
          return (
            <Button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              aria-current={active ? 'page' : undefined}
              className={`mx-1.5 my-0.5 flex w-[calc(100%-0.75rem)] cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left text-[13px] font-medium transition focus-visible:ring-3 focus-visible:ring-primary-tint focus-visible:outline-2 focus-visible:outline-primary ${
                active ? 'bg-primary-tint font-semibold text-primary-deep' : 'hover:bg-surface-sunken'
              }`}
            >
              <Icon className="size-4 shrink-0" />
              {item.label}
            </Button>
          )
        })}
      </nav>

      <div className="border-t border-border p-1.5">
        <Button
          type="button"
          onClick={logout}
          className="flex w-[calc(100%-0.75rem)] cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left text-[13px] font-medium text-danger transition hover:bg-danger-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
        >
          <LogOut className="size-4 shrink-0" />
          Logout
        </Button>
      </div>
      {businessSwitcherInFooter && <div className="workspace-business-footer border-t border-border">{businessProfile}</div>}
    </aside>
  )
}
