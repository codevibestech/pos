import { IconButton } from "../../components/Button.tsx";
import { useState } from 'react'
import { Menu } from 'lucide-react'
import { Modal } from '../../components/Modal.tsx'
import { MainSidebar, SettingsSidebar, type SidebarProps } from './Sidebar.tsx'
import './workspace-navigation.css'

/** Responsive shell navigation; apps continue to own routing and actions. */
export function WorkspaceNavigation({ settings, ...props }: SidebarProps & { settings: boolean }) {
  const [open, setOpen] = useState(false)
  const Sidebar = settings ? SettingsSidebar : MainSidebar
  const closeThen = (action: () => void) => { setOpen(false); action() }
  return <>
    <div className="workspace-desktop-navigation"><Sidebar {...props} /></div>
    <header className="workspace-mobile-bar">
      <IconButton type="button" aria-label="Open navigation" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Menu size={22} /></IconButton>
      <span>{props.businessLabel ?? props.currentUser?.name ?? 'My Business'}</span>
    </header>
    {open && <Modal title="Navigation" className="workspace-navigation-dialog" onClose={() => setOpen(false)}>
      <Sidebar {...props}
        onNavigate={(path) => closeThen(() => props.onNavigate(path))}
        onLogout={() => closeThen(props.onLogout)}
        onCreateInvoice={() => closeThen(props.onCreateInvoice)} />
    </Modal>}
  </>
}
