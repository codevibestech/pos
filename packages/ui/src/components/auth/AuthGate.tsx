import { AsyncError, LoadingSpinner } from '../AsyncState.tsx';
import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from './AuthProvider.tsx';

export function AuthStatus({ compact = false }: { compact?: boolean }) {
  const auth = useAuth();
  if (auth.checking) return <LoadingSpinner label="Checking your session" fullPage={!compact} />;
  return <div className={compact ? undefined : 'grid min-h-dvh place-items-center'}>
    <AsyncError title={auth.error || 'Could not check your session.'} onRetry={() => { void auth.reload(); }} />
  </div>;
}
export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  if (auth.checking || auth.error) return <AuthStatus />;
  if (!auth.session) return <Navigate to="/" state={{ returnTo: location.pathname + location.search + location.hash, sessionExpired: auth.status === 'expired' }} replace />;
  if (!auth.context?.businessId && location.pathname !== '/app/settings/company') return <Navigate to="/app/settings/company" replace />;
  return children;
}
