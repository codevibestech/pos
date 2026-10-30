import { Modal } from './Modal.tsx';

export function UnsavedChangesDialog({ onClose, onDiscard, onSave, savingDisabled = false }: {
  onClose: () => void;
  onDiscard: () => void;
  onSave: () => void;
  savingDisabled?: boolean;
}) {
  return <Modal title="Do you want to save your changes?" onClose={onClose} className="unsaved-changes-dialog">
    <p>You made few changes which are not saved. Would you like to save them before leaving this page?</p>
    <div className="unsaved-changes-actions"><button type="button" onClick={onDiscard}>Don't Save</button><button type="button" onClick={onSave} disabled={savingDisabled}>Save Changes</button></div>
  </Modal>;
}
