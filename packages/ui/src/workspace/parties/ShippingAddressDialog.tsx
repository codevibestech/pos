import { Button } from "../../components/Button.tsx";
import { PendingButton } from '../../components/AsyncState.tsx';
import { useMemo, useRef, useState } from 'react'
import { shippingAddressDraftSchema, type PartyAddressDraft, type ShippingAddressDraft } from '@pos/contracts'
import { Modal } from '../../components/Modal.tsx'
import { UnsavedDraftScope } from '../../components/UnsavedDraftScope.tsx'
import { useFormValidation } from '../../hooks/useFormValidation.ts'
import { useUnsavedClose } from '../../hooks/useUnsavedClose.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { PartyAddressFields, PartyInput } from './PartyFields.tsx'
import { FormInput } from '../../components/FormControls.tsx'
import { WorkspaceForm } from '../../components/WorkspaceForm.tsx'
import { emptyPartyAddress } from './partyForm.ts'

export function ShippingAddressDialog({ billing, initial, onSave, onClose }: {
  billing: PartyAddressDraft; initial?: ShippingAddressDraft | undefined; onSave: (address: ShippingAddressDraft) => void; onClose: () => void;
}) {
  const baseline = initial ?? { ...emptyPartyAddress(), name: '' }
  const [draft, setDraft] = useState(baseline)
  const [same, setSame] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const value = useMemo(() => same ? {...billing,name:draft.name} : draft, [same,billing,draft])
  const validation = useFormValidation(shippingAddressDraftSchema,value,{prefix:'shipping'})
  const action = useUIAction()
  const errors = validation.errors
  const dirty = same || JSON.stringify(draft) !== JSON.stringify(baseline)
  const save = async () => {
    const result = validation.validate()
    if (!result) { requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`[name="shipping.${validation.firstError}"]`)?.focus()); return false }
    return action.run(() => onSave(result), value)
  }
  const guard = useUnsavedClose({ dirty, onClose, onSave: save, savingDisabled: action.pending })
  const close = () => { if (!action.pending) guard.requestClose() }
  return <UnsavedDraftScope dirty={dirty} onSave={save} onDiscard={onClose} savingDisabled={action.pending}><Modal title={initial ? 'Edit Shipping Address' : 'Add Shipping Address'} className="party-shipping-dialog" onClose={close}>
    <WorkspaceForm ref={formRef} inert={action.pending} className="party-shipping-form" onSubmit={save} onSaved={onClose}>
      <div className="party-form-grid">
        <div className="party-form-wide"><PartyInput label="Shipping Name" name="shipping.name" required maxLength={200} placeholder="Enter Name" value={draft.name} onChange={(event) => { setDraft({ ...draft, name: event.target.value }) }} error={errors['shipping.name']} /></div>
        <label className="party-shipping-same party-form-wide"><FormInput type="checkbox" checked={same} onChange={(event) => { setSame(event.target.checked) }} />Same as Billing Address</label>
        <PartyAddressFields shipping disabled={same} prefix="shipping" value={same ? billing : draft} onChange={(address) => { setSame(false); setDraft({ ...draft, ...address }) }} errors={errors} />
      </div>
      <footer className="party-dialog-footer"><Button type="button" onClick={close}>Cancel</Button><PendingButton pending={action.pending} type="submit" className="party-dialog-save" disabled={action.pending}>Save</PendingButton></footer>
    </WorkspaceForm>
  </Modal>{guard.confirmation}</UnsavedDraftScope>
}
