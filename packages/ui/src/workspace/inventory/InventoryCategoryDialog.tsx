import { useMemo, useState } from 'react'
import { createItemCategorySchema } from '@pos/contracts'
import { uuidv7 } from 'uuidv7'
import { ConfirmationDialog } from '../../components/ConfirmationDialog.tsx'
import { Modal } from '../../components/Modal.tsx'
import { PartyInput } from '../parties/PartyFields.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import '../parties/party-dialog.css'

export function InventoryCategoryDialog({ initial, categories, onClose, onSave, onDelete, live = false }: {
  initial: string | null
  categories: readonly string[]
  onClose: () => void
  onSave: (name: string, mutationId: string) => void | Promise<void>
  onDelete: (mutationId: string) => void | Promise<void>
  live?: boolean
}) {
  const [name, setName] = useState(initial ?? '')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const action = useUIAction()
  const saveIntent = useMemo(() => ({ mutationId: uuidv7() }), [name])
  const [deleteIntent] = useState(() => ({ mutationId: uuidv7() }))

  function validate() {
    const result = createItemCategorySchema.safeParse({ name, mutationId: saveIntent.mutationId })
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Enter a category name.')
      return
    }
    if (!live && categories.some(value => value !== initial && value.toLowerCase() === result.data.name.toLowerCase())) {
      setError('A category with this name already exists.')
      return
    }
    setError('')
    return result.data.name
  }

  return <>
    <Modal title={initial === null ? 'Create Category' : `Edit ${initial}`} className="party-shipping-dialog party-category-dialog" onClose={() => { if (!action.pending) onClose() }}>
      <form noValidate inert={action.pending} onSubmit={event => {
        event.preventDefault()
        const validName = validate()
        if (validName) void action.run(() => onSave(validName, saveIntent.mutationId), saveIntent)
      }}>
        <div className="party-category-body">
          <PartyInput name="name" label="Category Name" autoFocus maxLength={120} value={name} error={error}
            onChange={event => { setName(event.target.value); setError('') }} />
        </div>
        <footer className="party-dialog-footer">
          {initial !== null && <button type="button" className="party-category-delete" onClick={() => setDeleting(true)}>Delete Category</button>}
          <div><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="party-dialog-save">{initial === null ? 'Add' : 'Save'}</button></div>
        </footer>
      </form>
    </Modal>
    {deleting && <ConfirmationDialog title="Delete category?" description={live ? 'Unassign active items before deleting this category.' : 'Items in this category will become uncategorised in this preview.'} confirmLabel="Delete Category" pending={action.pending} onClose={() => { if (!action.pending) setDeleting(false) }} onConfirm={() => { void action.run(() => onDelete(deleteIntent.mutationId), deleteIntent) }} />}
  </>
}
