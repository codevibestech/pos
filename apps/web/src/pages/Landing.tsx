import { Drawer, LandingView, SessionForm } from '@pos/ui';
import { useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { BRAND } from '../config';
import { useAuth } from '../platform/AuthProvider';
import { AuthStatus } from '../platform/AuthGate';
import { useAuthActions } from '../platform/useAuthActions';
import { webReturnDestination } from '../platform/returnDestination';

export default function Landing() {
  const auth = useAuth();

  const location = useLocation();
  const [pending, setPending] = useState(false);
  const requestClose = useRef<() => void>(() => {});
  const destination = webReturnDestination(location.state?.returnTo);
  const actions = useAuthActions(destination);
  if (auth.session) return <Navigate to={destination} replace />;
  return <LandingView brand={BRAND} currentUser={null} renderLogin={props => <Drawer open={props.open} onClose={() => { if (auth.checking || auth.error || !auth.config) props.onClose(); else requestClose.current(); }} dismissDisabled={pending} title="Login">
    {props.open && (auth.checking || auth.error || !auth.config ? <AuthStatus compact /> :
      <SessionForm config={auth.config} {...actions} onPendingChange={setPending} onClose={props.onClose} bindClose={handler => { requestClose.current = handler; }} />)}
  </Drawer>} />;
}
