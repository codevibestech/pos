import { PendingButton } from '../../components/AsyncState.tsx';
import type { ActionResult } from '../types.ts'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { useMemo, useRef, useState } from 'react'
import { Check, CircleHelp } from 'lucide-react'
import { contactPhoneSchema, isPhoneInputEdit } from '@pos/contracts'
import { useUnsavedClose } from '../../hooks/useUnsavedClose.tsx'
import { DescriptionSelect } from '../../components/DescriptionSelect.tsx'
import { Modal } from '../../components/Modal.tsx'
import { PREVIEW_USER_ROLE_OPTIONS } from '../../referenceUserRoles.ts'
import { UserRolesDialog } from '../../components/UserRolesDialog.tsx'
import './add-user-dialog.css'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

/** Presentation labels only; these are not server authorization roles. */


export default function AddUserDialog({ businessName, onClose, onSave, editingUser }: {
  businessName: string;
  editingUser?: { name: string; phone: string; roleLabel: string };
  onClose: () => void;
  onSave: (user: { name: string; phone: string; roleLabel: string }) => ActionResult;
}) {
  const action = useUIAction()
  const formRef = useRef<HTMLFormElement>(null)
  const [roleError, setRoleError] = useState(false)
  const [name, setName] = useState(editingUser?.name ?? '')
  const [phone, setPhone] = useState(editingUser?.phone ?? '')
  const [role, setRole] = useState(editingUser?.roleLabel ?? '')
  const revision = useMemo(() => ({}), [name, phone, role])
  const [submitted, setSubmitted] = useState(false)
  const [showRoleHelp, setShowRoleHelp] = useState(false)
  const roleOptions = editingUser
    ? PREVIEW_USER_ROLE_OPTIONS.some((option) => option.id === editingUser.roleLabel) ? [...PREVIEW_USER_ROLE_OPTIONS] : [...PREVIEW_USER_ROLE_OPTIONS, { id: editingUser.roleLabel, label: editingUser.roleLabel }]
    : [...PREVIEW_USER_ROLE_OPTIONS, { id: 'Admin', label: 'Admin' }, { id: 'Accountant', label: 'Accountant / Advocate' }]
  const parsedPhone = contactPhoneSchema.safeParse(phone)
  const valid = Boolean(name.trim() && (editingUser || parsedPhone.success) && role)

  const saveUser = async () => {
    setSubmitted(true)
    setRoleError(!role)
    const nameInput = formRef.current?.querySelector<HTMLInputElement>('input[autocomplete="name"]')
    if (!editingUser) nameInput?.setCustomValidity(name.trim() ? '' : 'Enter the user’s name.')
    if (!formRef.current?.reportValidity()) return false
    if (!editingUser && !parsedPhone.success) {
      formRef.current?.querySelector<HTMLInputElement>('input[type="tel"]')?.focus()
      return false
    }
    if (!valid) return false
    if (!await action.run(() => onSave({ name: name.trim(), phone: editingUser ? editingUser.phone : parsedPhone.success ? parsedPhone.data : '', roleLabel: role }), revision)) return false
    return true
  }
  const dirty = name !== (editingUser?.name ?? '') || phone !== (editingUser?.phone ?? '') || role !== (editingUser?.roleLabel ?? '')
  const closeGuard = useUnsavedClose({ dirty, onClose: () => { if (!action.pending) onClose() }, onSave: saveUser, savingDisabled: action.pending })
  return <><Modal title={editingUser ? 'Edit User' : 'Add User'} className="add-user-dialog" onClose={closeGuard.requestClose}>
    <form noValidate inert={action.pending} ref={formRef} className="add-user-form" onSubmit={(event) => { event.preventDefault(); saveUser() }}>
      <div className="add-user-fields">
        <label><span className="outlined-field-caption">Name</span><FormInput disabled={Boolean(editingUser)} autoFocus={!editingUser} required maxLength={200} autoComplete="name" placeholder="Enter user's name" value={name} onChange={(event) => { event.target.setCustomValidity(''); setName(event.target.value) }} /></label>
        <label><span className="outlined-field-caption">Mobile Number</span><FormInput disabled={Boolean(editingUser)} required type="tel" autoComplete="tel" placeholder="Enter user's mobile number" value={phone} onChange={(event) => { if (isPhoneInputEdit(event.target.value)) setPhone(event.target.value) }} aria-invalid={!editingUser && submitted && !parsedPhone.success} aria-describedby={!editingUser && submitted && !parsedPhone.success ? 'add-user-phone-error' : undefined} />{!editingUser && submitted && !parsedPhone.success && <small id="add-user-phone-error" className="add-user-error">{parsedPhone.error.issues[0]?.message}</small>}</label>
        <div className="add-user-role-field"><DescriptionSelect outlined label="User Role" error={roleError ? 'Select a user role.' : undefined} value={role} onChange={(value) => { setRole(value); setRoleError(false) }} options={roleOptions} /></div>
        {!editingUser && <label><span className="outlined-field-caption">Business</span><FormSelect disabled aria-label="Business" value="current"><option value="current">{businessName}</option></FormSelect></label>}
      </div>
      {editingUser && role === 'Partner' && <div className="edit-user-permission">Access to all features except settings <Check size={16} aria-hidden="true" /></div>}
      <div className="add-user-role-note">To know more about {role || 'Admin'}’s permissions click <button type="button" aria-expanded={showRoleHelp} aria-haspopup="dialog" onClick={() => setShowRoleHelp((current) => !current)}>User Roles <CircleHelp size={15} /></button></div>

      <footer className="add-user-footer"><button type="button" onClick={closeGuard.requestClose}>Cancel</button><PendingButton pending={action.pending} type="submit" disabled={action.pending}>Save</PendingButton></footer>
    </form>
  </Modal>{closeGuard.confirmation}{showRoleHelp && <UserRolesDialog onClose={() => setShowRoleHelp(false)} />}</>
}
