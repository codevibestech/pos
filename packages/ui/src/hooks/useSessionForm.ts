import { useEffect, useMemo, useRef, useState } from 'react';
import { authFormDraftSchema, isPhoneInputEdit, loginPhoneInputSchema } from '@pos/contracts';
import { uuidv7 } from 'uuidv7';
import type { SessionFormProps } from '../components/auth/SessionForm.tsx';
import { useFormValidation } from './useFormValidation.ts';
import { useUIAction } from './useUIAction.ts';
import { useCredentialExit } from './useCredentialExit.tsx';

export function useSessionForm(props: SessionFormProps) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [businessName, setBusinessName] = useState('');
  const businessId = useRef<string>(null);
  const [code, setCode] = useState('');
  const [codeRequested, setCodeRequested] = useState(false);
  const [failure, setFailure] = useState('');
  const [retryAt, setRetryAt] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  const action = useUIAction();
  const draft = useMemo(() => ({ method: props.config.method, register: !!props.register, phone, password, confirmPassword, businessName, code, codeRequested }), [props.config.method, props.register, phone, password, confirmPassword, businessName, code, codeRequested]);
  const validation = useFormValidation(authFormDraftSchema, draft);
  useEffect(() => { props.onPendingChange?.(action.pending); }, [action.pending, props.onPendingChange]);
  useEffect(() => { if (codeRequested) codeRef.current?.focus(); }, [codeRequested]);
  useEffect(() => {
    const update = () => setRemaining(Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)));
    update();
    if (!retryAt) return;
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);
  const requestCode = async (number: string) => {
    if (draft.register && draft.method === 'password') await props.requestRegistrationOtp(number);
    else await props.requestOtp(number);
    setCode(''); setCodeRequested(true);
    validation.reset();
    // A UI throttle, never proof that the server's own request budget permits a send.
    setRetryAt(Date.now() + props.resendCooldownSeconds * 1000);
  };
  const submit = () => action.run(async () => {
    const value = validation.validate();
    if (!value) { document.getElementById(`auth-${validation.firstError}`)?.focus(); return false; }
    setFailure('');
    try {
      if (value.method === 'otp') {
        if (value.codeRequested) await props.verifyOtp(value.phone, value.code); else await requestCode(value.phone);
      } else if (value.register) {
        if (value.codeRequested) {
          businessId.current ??= uuidv7();
          await props.signup({ phone: value.phone, password: value.password, code: value.code,
            business: { id: businessId.current, name: value.businessName } });
        } else await requestCode(value.phone);
      } else await props.login(value.phone, value.password);
      return true;
    } catch (error) { setFailure(error instanceof Error ? error.message : 'Connection failed. Try again.'); return false; }
  }, draft);
  const discard = () => { setPhone(''); setPassword(''); setConfirmPassword(''); setBusinessName(''); setCode(''); setCodeRequested(false); setRetryAt(0); setFailure(''); businessId.current = null; validation.reset(); };
  const exit = useCredentialExit({ dirty: !!(phone || password || confirmPassword || businessName || code), pending: action.pending, discard, onClose: props.onClose });
  useEffect(() => { props.bindClose?.(exit.requestClose); });
  const changePhone = (value: string) => { if (isPhoneInputEdit(value)) setPhone(value); };
  return {
    phone, setPhone: changePhone, password, setPassword, confirmPassword, setConfirmPassword, businessName, setBusinessName, code, setCode,
    codeRequested, codeRef, remaining, failure, pending: action.pending, validation, submit, confirmation: exit.confirmation,
    changeNumber: () => { setCodeRequested(false); setCode(''); setRetryAt(0); businessId.current = null; validation.reset(); },
    resend: () => action.run(async () => {
      const number = loginPhoneInputSchema.safeParse(phone);
      if (Date.now() < retryAt || !number.success) return false;
      setFailure('');
      try { await requestCode(number.data); return true; }
      catch (error) { setFailure(error instanceof Error ? error.message : 'Could not request a code.'); return false; }
    }),
  };
}
