import { Button, IconButton } from "../../components/Button.tsx";
import { PendingButton } from '../../components/AsyncState.tsx';
import { useCallback, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, Pencil, Plus } from 'lucide-react'
import { partyCategoryDraftSchema } from '@pos/contracts'
import { Modal } from '../../components/Modal.tsx'
import { UnsavedDraftScope } from '../../components/UnsavedDraftScope.tsx'
import { ConfirmationDialog } from '../../components/ConfirmationDialog.tsx'
import { useDropdownPopover } from '../../hooks/useDropdownPopover.ts'
import { PopoverPanel } from '../../components/PopoverPanel.tsx'
import { useUnsavedClose } from '../../hooks/useUnsavedClose.tsx'
import { useFormValidation } from '../../hooks/useFormValidation.ts'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { PartyInput } from './PartyFields.tsx'
import { FormInput } from '../../components/FormControls.tsx'
import { WorkspaceForm } from '../../components/WorkspaceForm.tsx'

export function CategoryDialog({ initial, onClose, onSaved, onDeleted }: { initial: string | null; onClose: () => void; onSaved: (name: string) => void; onDeleted: () => void }) {
  const { savePartyCategory, deletePartyCategory, partyIntegration: live } = useWorkspaceUI()
  const [saveCategory] = useState(() => savePartyCategory)
  const [archiveCategory] = useState(() => deletePartyCategory)
  const [attempted,setAttempted] = useState(false)
  const [name, setName] = useState(initial ?? '')
  const value = useMemo(() => ({name}),[name])
  const validation = useFormValidation(partyCategoryDraftSchema,value)
  const [deleting, setDeleting] = useState(false)
  const action = useUIAction()
  const deleteIntent = useRef({})
  const save = async () => {
    const result = validation.validate()
    if (!result) return false
    if (live) setAttempted(true)
    const saved = await action.run(() => saveCategory(initial, result.name), value)
    if (saved) onSaved(result.name)
    return saved
  }
  const guard = useUnsavedClose({ dirty: name !== (initial ?? ''), onClose, onSave: save, savingDisabled: action.pending })
  return <UnsavedDraftScope dirty={name !== (initial ?? '')} onSave={save} onDiscard={onClose} savingDisabled={action.pending}><Modal title={initial === null ? 'Create Category' : `Edit ${initial}`} className="party-shipping-dialog party-category-dialog" onClose={() => { if (!action.pending) guard.requestClose() }}>
    <WorkspaceForm inert={action.pending} onSubmit={save} onSaved={onClose}>
      <div className="party-category-body"><PartyInput disabled={!!live && attempted} name="name" label="Category Name" autoFocus maxLength={200} value={name} onChange={(event) => { setName(event.target.value) }} error={validation.errors.name} /></div>
      <footer className="party-dialog-footer">{initial !== null && <Button type="button" className="party-category-delete" onClick={() => setDeleting(true)}>{live ? 'Archive Category' : 'Delete Category'}</Button>}<div><Button type="button" onClick={guard.requestClose}>Cancel</Button><PendingButton pending={action.pending && !deleting} type="submit" className="party-dialog-save">Add</PendingButton></div></footer>
    </WorkspaceForm>
  </Modal>{guard.confirmation}{deleting && initial !== null && <ConfirmationDialog title={live ? "Archive category?" : "Delete category?"} description={live ? "Archive this category? Remove its active party assignments first. Existing assignments are never cleared automatically." : "Parties using this category will become uncategorised in this preview."} pending={action.pending} confirmLabel="Delete Category" onClose={() => { if (!action.pending) setDeleting(false) }} onConfirm={() => { void action.run(() => archiveCategory(initial), deleteIntent.current).then((deleted) => { if (deleted) { onDeleted(); onClose() } }) }} />}</UnsavedDraftScope>
}

export function PartyCategorySelect({ value, onChange, onEditCategory }: { value: string; onChange: (value: string) => void; onEditCategory: (initial: string | null) => void }) {
  const { partyCategories } = useWorkspaceUI()
  return <CategorySelect categories={partyCategories} label="Party Category" value={value} onChange={onChange} onEditCategory={onEditCategory} />
}

export function CategorySelect({ categories, label, hideLabel, itemCategories, counts, value, onChange, onEditCategory, disabled, stackedLabel }: {
  disabled?: boolean | undefined
  stackedLabel?: boolean
  categories: readonly string[]
  label: string
  hideLabel?: boolean
  itemCategories?: boolean
  counts?: ReadonlyMap<string, number>
  value: string
  onChange: (value: string) => void
  onEditCategory?: ((initial: string | null) => void) | undefined
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const close = useCallback(() => setOpen(false), [])
  const { rootRef, anchorRef, menuRef, position } = useDropdownPopover(open, close, 240)
  const inputRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const filtered = categories.filter((category) => category.toLowerCase().includes(query.toLowerCase()))
  const choose = (name: string) => { onChange(name); close(); inputRef.current?.focus() }
  return <><div ref={rootRef} className="party-form-field party-category-select">
    <label className={hideLabel ? 'sr-only' : stackedLabel ? undefined : 'outlined-field-caption'} htmlFor={id}>{label}</label>
    <div ref={anchorRef} className="party-category-anchor"><FormInput ref={inputRef} id={id} disabled={disabled} role="combobox" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${id}-options` : undefined} placeholder="Search Categories" value={open ? query : value} onClick={() => { setQuery(''); setOpen(true) }} onChange={(event) => { setQuery(event.target.value); setOpen(true) }} onKeyDown={(event) => {
      if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); requestAnimationFrame(() => menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus()) }
      if (event.key === 'Enter' && open) { event.preventDefault(); if (filtered[0]) choose(filtered[0]) }
    }} /><IconButton type="button" disabled={disabled} aria-label={itemCategories ? 'Show item categories' : 'Show party categories'} aria-expanded={open} onClick={() => { setQuery(''); setOpen(!open) }}><ChevronDown size={16} /></IconButton></div>
    {open && <PopoverPanel ref={menuRef} id={`${id}-options`} role="dialog" aria-label={itemCategories ? 'Item categories' : 'Party categories'} className="party-category-options" style={position}>
      {value && <div className="party-category-row"><Button type="button" onClick={() => choose('')}>{hideLabel ? 'All categories' : 'No category'}</Button></div>}
      {filtered.map((name) => <div className="party-category-row" key={name}><Button type="button" aria-pressed={value === name} onClick={() => choose(name)}>{name}{counts && ` (${counts.get(name) ?? 0})`}</Button>{onEditCategory && <IconButton type="button" aria-label={`Edit category ${name}`} onClick={() => { close(); onEditCategory(name) }}><Pencil size={18} /></IconButton>}</div>)}
      {!filtered.length && <p>No categories found.</p>}
      {onEditCategory && <Button type="button" className="party-add-shipping" onClick={() => { close(); onEditCategory(null) }}><Plus size={16} />{itemCategories ? 'Add Category' : 'Create Category'}</Button>}
    </PopoverPanel>}
  </div></>
}
