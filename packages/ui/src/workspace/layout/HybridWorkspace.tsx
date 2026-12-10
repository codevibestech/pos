import { Button, IconButton } from "../../components/Button.tsx";
import { useId, useState, type ReactNode } from 'react'
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { Modal } from '../../components/Modal.tsx'
import { PURCHASE_INVOICES_PATH } from '@pos/contracts'
import { MAIN_NAV, SETTINGS_ENTRY, SETTINGS_NAV, type NavItem } from '../config/navigation.ts'
import { ProfileBlock, WorkspaceCreateAction, type SidebarProps } from './Sidebar.tsx'
import './hybrid-workspace.css'
import './workspace-surfaces.css'

const primaryNavigation = MAIN_NAV[0]!.items.filter(item => item.path !== '/app/reports')
const secondaryNavigation = MAIN_NAV.map(section => ({
  ...section,
  items: section.items.filter(item => !primaryNavigation.includes(item)),
}))
const matchesRoute = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(path + '/')

export function HybridWorkspace({ children, collapsed, onCollapsedChange, brand, purchaseInvoices = false, ...props }: SidebarProps & {
  children: ReactNode
  brand: string
  purchaseInvoices?: boolean
  collapsed: boolean
  onCollapsedChange: (collapsed: boolean) => void
}) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [hint, setHint] = useState<{ text: string; top: number } | null>(null)
  const navigationId = useId()
  const showHint = (target: EventTarget | null) => {
    if (!collapsed || !(target instanceof Element)) return
    const button = target.closest('button')
    const text = button?.getAttribute('aria-label') ?? button?.getAttribute('title')
    if (button && text) setHint({ text, top: Math.min(button.getBoundingClientRect().top, window.innerHeight - 40) })
  }
  const settings = props.pathname.startsWith('/app/settings')
  const workspacePrimary = purchaseInvoices ? primaryNavigation.map(item => item.path === '/app/purchases'
    ? { ...item, children: [{ label: 'Purchase Invoices', path: PURCHASE_INVOICES_PATH }] } : item) : primaryNavigation
  const activeModule = workspacePrimary.find(item => matchesRoute(props.pathname, item.path) ||
    item.children?.some(child => matchesRoute(props.pathname, child.path)))
  const contextItems = settings ? SETTINGS_NAV : activeModule?.children ?? []
  const navigate = (path: string) => {
    setMobileOpen(false)
    props.onNavigate(path)
  }
  const goTo = (item: NavItem) => navigate(item.children?.[0]?.path ?? item.path)
  const renderItem = (item: NavItem) => {
    const Icon = item.icon
    const active = matchesRoute(props.pathname, item.path) || item.children?.some(child => matchesRoute(props.pathname, child.path)) === true
    return <div className="hybrid-nav-item" key={item.path}>
      <Button type="button" aria-label={item.label} title={item.label}
        aria-current={active ? 'page' : undefined} onClick={() => goTo(item)}>
        <Icon size={18} aria-hidden="true" /><span>{item.label}</span>
      </Button>
      {active && item.children && <div className="hybrid-nested">
        {item.children.map(child => <Button type="button" key={child.path}
          title={child.label} aria-label={child.label}
          aria-current={props.pathname === child.path ? 'page' : undefined}
          onClick={() => navigate(child.path)}>{child.label}</Button>)}
      </div>}
    </div>
  }
  const sidebar = <>
    <nav aria-label="Business tools" className="hybrid-tools">
      <div className="hybrid-mobile-primary">{workspacePrimary.map(renderItem)}</div>
      {secondaryNavigation.map(section => <section key={section.heading}>
        {section.heading && <p className="hybrid-group-title">{section.heading}</p>}
        {section.items.map(renderItem)}
      </section>)}
    </nav>
    <div className="hybrid-sidebar-bottom">
      {renderItem(SETTINGS_ENTRY)}
      {settings && <Button className="hybrid-logout" type="button" title="Logout" aria-label="Logout"
        onClick={() => { setMobileOpen(false); props.onLogout() }}>
        <LogOut size={18} aria-hidden="true" /><span>Logout</span>
      </Button>}
      <div className="hybrid-business">
        <ProfileBlock {...props} settings hideSettingsShortcut onNavigate={navigate} />
      </div>
    </div>
  </>

  return <div className={`hybrid-workspace ${collapsed ? 'hybrid-collapsed' : ''}`}>
    <header className="hybrid-topbar">
      <Button type="button" className="hybrid-desktop-toggle" aria-controls={navigationId}
        aria-expanded={!collapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        onClick={() => { setHint(null); onCollapsedChange(!collapsed) }}>
        {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
      </Button>
      <IconButton type="button" className="hybrid-mobile-toggle" aria-label="Open navigation"
        aria-expanded={mobileOpen} aria-haspopup="dialog" onClick={() => setMobileOpen(true)}><Menu size={20} /></IconButton>
      <span className="hybrid-brand">{brand}</span>
      <nav className="hybrid-primary" aria-label="Primary navigation">
        {workspacePrimary.map(item => <Button type="button" key={item.path}
          aria-current={activeModule === item ? 'page' : undefined} onClick={() => goTo(item)}>
          {item.label}
        </Button>)}
      </nav>
      <WorkspaceCreateAction {...props} onNavigate={navigate} />
    </header>
    <aside id={navigationId} className="hybrid-sidebar"
      onFocusCapture={event => showHint(event.target)} onBlurCapture={() => setHint(null)}
      onMouseOver={event => showHint(event.target)} onMouseLeave={() => setHint(null)}>{sidebar}</aside>
    {collapsed && hint && <div className="hybrid-tooltip" role="tooltip" style={{ top: hint.top }}>{hint.text}</div>}
    {mobileOpen && <Modal title="Navigation" className="hybrid-navigation-dialog" onClose={() => setMobileOpen(false)}>
      {sidebar}
    </Modal>}
    <div className="hybrid-content">
      {contextItems.length > 0 && <nav className="hybrid-context" aria-label={settings ? 'Settings navigation' : `${activeModule?.label} navigation`}>
        {contextItems.map(item => <Button type="button" key={item.path}
          aria-current={matchesRoute(props.pathname, item.path) &&
            !contextItems.some(other => other.path !== item.path && other.path.length > item.path.length && matchesRoute(props.pathname, other.path)) ? 'page' : undefined}
          onClick={() => navigate(item.path)}>{item.label}</Button>)}
      </nav>}
      <main>{children}</main>
    </div>
  </div>
}
