import { Button } from "../components/Button.tsx";
import { useState } from 'react';
import { useBeforeUnload, useBlocker } from 'react-router-dom';
import { Modal } from '../components/Modal.tsx';

/** Credentials can be discarded, never saved or submitted by a navigation prompt. */
export function useCredentialExit({ dirty, pending, discard, onClose }: {
  dirty: boolean; pending: boolean; discard: () => void; onClose?: (() => void) | undefined;
}) {
  const [closing, setClosing] = useState(false);
  const blocker = useBlocker(() => dirty || pending);
  useBeforeUnload(event => { if (dirty || pending) { event.preventDefault(); event.returnValue = ''; } });
  const stay = () => { setClosing(false); if (blocker.state === 'blocked') blocker.reset(); };
  const leave = () => {
    if (pending) return;
    discard(); setClosing(false);
    if (blocker.state === 'blocked') blocker.proceed(); else onClose?.();
  };
  return {
    requestClose: () => { if (pending) return; if (dirty) setClosing(true); else onClose?.(); },
    confirmation: closing || blocker.state === 'blocked' ? <Modal title="Discard sign-in details?" onClose={stay} className="unsaved-changes-dialog">
      <p>{pending ? 'Wait for the current request to finish. Your details have not been discarded.' : 'Your password and code cannot be saved as a draft. Leaving will discard the entered details.'}</p>
      <div className="unsaved-changes-actions"><Button type="button" onClick={stay}>Stay</Button><Button type="button" disabled={pending} onClick={leave}>Discard and leave</Button></div>
    </Modal> : null,
  };
}
