import type { ComponentProps, ReactNode, Ref } from 'react'
import { Eye, FilePenLine, Keyboard, Plus, ScanBarcode, Settings } from 'lucide-react'
import { Button, IconButton } from '../../components/Button.tsx'
import { WorkspaceBackButton } from '../../components/WorkspaceBackButton.tsx'
import { WorkspaceHeader } from '../../components/WorkspaceHeader.tsx'
import { WorkspaceTabGroup, workspaceTabPanelAttributes } from '../../components/WorkspaceTabs.tsx'
import { workspaceButton } from '../workspaceControls.ts'

export type VoucherEditorMode = 'edit' | 'preview'

const modeClass = 'inline-flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-ink-muted aria-selected:bg-white aria-selected:font-medium aria-selected:text-primary-deep disabled:cursor-not-allowed disabled:opacity-50'

export function VoucherEditorLayout({ titleId, className = '', children, ref }: {
  titleId: string
  className?: string
  children: ReactNode
  ref?: Ref<HTMLElement>
}) {
  return <section ref={ref} className={'flex h-dvh min-w-0 flex-col gap-2 p-2 text-ink-body ' + className} aria-labelledby={titleId}>
    {children}
  </section>
}

export function VoucherEditorHeader({ title, titleId, backTo, modeId, mode, onModeChange, previewDisabled = false,
  settingsLabel = 'Quick Settings', onSettings, shortcutsOpen, onShortcuts, children }: {
  title: string
  titleId: string
  backTo: string
  modeId: string
  mode: VoucherEditorMode
  onModeChange: (mode: VoucherEditorMode) => void
  previewDisabled?: boolean
  settingsLabel?: string
  onSettings: () => void
  shortcutsOpen: boolean
  onShortcuts: () => void
  children: ReactNode
}) {
  return <WorkspaceHeader
    className="grid shrink-0 items-center gap-3 rounded-lg border border-border bg-white p-3 shadow-sm xl:grid-cols-[1fr_auto_1fr]"
    titleId={titleId}
    title={title}
    titleClassName="text-lg font-semibold text-ink"
    headingClassName="flex items-center gap-4"
    leading={<WorkspaceBackButton className={workspaceButton} label="Exit" iconSize={16} to={backTo}>Exit</WorkspaceBackButton>}
    actions={<>
      <WorkspaceTabGroup id={modeId} label="Editor mode" value={mode} onChange={onModeChange} separatePanels
        className="flex w-fit rounded-lg bg-bg p-0.5 text-sm" options={[
          { id: 'edit', label: 'Edit Mode', icon: <FilePenLine size={16} />, className: modeClass },
          { id: 'preview', label: 'Preview Mode', icon: <Eye size={16} />, className: modeClass, disabled: previewDisabled },
        ]} />
      <div className="flex flex-wrap items-center gap-2 xl:justify-end">
        <IconButton type="button" className={workspaceButton + ' px-2 enabled:cursor-pointer'} aria-label={settingsLabel} title={settingsLabel} onClick={onSettings}><Settings size={16} /></IconButton>
        {children}
        <IconButton type="button" className={workspaceButton} aria-label="Keyboard shortcuts" title="Keyboard shortcuts" aria-haspopup="dialog" aria-expanded={shortcutsOpen} onClick={onShortcuts}><Keyboard size={17} /></IconButton>
      </div>
    </>}
  />
}

export function VoucherEditorPanel({ modeId, mode, className = '', ...props }: ComponentProps<'div'> & {
  modeId: string
  mode: VoucherEditorMode
}) {
  const surface = mode === 'edit' ? 'bg-white shadow-sm' : 'bg-surface-sunken'
  return <div {...workspaceTabPanelAttributes(modeId, mode, true)} {...props}
    className={'min-h-0 min-w-0 flex-1 overflow-auto rounded-lg border border-border ' + surface + ' ' + className} />
}

export function VoucherEditorDetails({ billing, shipping, details }: { billing: ReactNode; shipping?: ReactNode; details: ReactNode }) {
  const addressPanel = 'min-w-0 border-b border-border md:border-b-0 md:border-r'
  return <div className={'grid border-b border-border ' + (shipping ? 'md:grid-cols-[3fr_3fr_4fr]' : 'md:grid-cols-[3fr_2fr]')}>
    <div className={addressPanel}>{billing}</div>
    {shipping && <div className={addressPanel}>{shipping}</div>}
    {details}
  </div>
}

export function VoucherEditorSection({ heading, actions, children }: {
  heading: string
  actions?: ReactNode
  children: ReactNode
}) {
  return <section className="min-w-0">
    <header className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-border px-3 text-xs font-semibold text-ink-muted">
      <h2>{heading}</h2>{actions}
    </header>
    {children}
  </section>
}

export function VoucherItemActions({ onAdd, onScan, invalid }: { onAdd: () => void; onScan: () => void; invalid?: boolean }) {
  return <div className="flex flex-wrap gap-3">
    <Button type="button" className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded border border-dashed border-current px-3 text-sm text-primary-deep"
      aria-label="+ Add Item" aria-invalid={invalid} onClick={onAdd}><Plus size={15} aria-hidden="true" />Add Item</Button>
    <Button type="button" className={workspaceButton + ' cursor-pointer'} onClick={onScan}><ScanBarcode size={16} />Scan Barcode</Button>
  </div>
}
