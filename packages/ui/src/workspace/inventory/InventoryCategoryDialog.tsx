import { useState } from 'react'
import { partyCategoryDraftSchema } from '@pos/contracts'
import { ConfirmationDialog } from '../../components/ConfirmationDialog.tsx'
import { Modal } from '../../components/Modal.tsx'
import { PartyInput } from '../parties/PartyFields.tsx'
import '../parties/party-dialog.css'

export function InventoryCategoryDialog({ initial, categories, onClose, onSave, onDelete }: {
  initial: string | null
  categories: readonly string[]
  onClose: () => void
  onSave: (name: string) => void
  onDelete: () => void
}) {
  const [name, setName] = useState(initial ?? '')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)

  function validate() {
    const result = partyCategoryDraftSchema.safeParse({ name })
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Enter a category name.')
      return
    }
    if (categories.some(value => value !== initial && value.toLowerCase() === result.data.name.toLowerCase())) {
      setError('A category with this name already exists.')
      return
    }
    setError('')
    return result.data.name
  }

  return <>
    <Modal title={initial === null ? 'Create Category' : `Edit ${initial}`} className="party-shipping-dialog party-category-dialog" onClose={onClose}>
      <form noValidate onSubmit={event => {
        event.preventDefault()
        const validName = validate()
        if (validName) onSave(validName)
      }}>
        <div className="party-category-body">
          <PartyInput name="name" label="Category Name" autoFocus maxLength={200} value={name} error={error}
            onBlur={validate} onChange={event => { setName(event.target.value); setError('') }} />
        </div>
        <footer className="party-dialog-footer">
          {initial !== null && <button type="button" className="party-category-delete" onClick={() => setDeleting(true)}>Delete Category</button>}
          <div><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="party-dialog-save">{initial === null ? 'Add' : 'Save'}</button></div>
        </footer>
      </form>
    </Modal>
    {deleting && <ConfirmationDialog title="Delete category?" description="Items in this category will become uncategorised in this preview." confirmLabel="Delete Category" onClose={() => setDeleting(false)} onConfirm={onDelete} />}
  </>
}
