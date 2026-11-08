import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from './AuthProvider.tsx';

export function AuthStatus({ compact = false }: { compact?: boolean }) {
  const auth = useAuth();
  return <div role="status" className={`flex items-center justify-center p-6${compact ? '' : ' min-h-dvh'}`}><div className="max-w-md space-y-4 text-center">
    <p>{auth.error || 'Checking your session…'}</p>
    {auth.error && <button className="rounded-lg bg-primary px-4 py-2 text-white" onClick={() => void auth.reload()}>Try again</button>}
  </div></div>;
}
export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  if (auth.checking || auth.error) return <AuthStatus />;
  if (!auth.session) return <Navigate to="/" state={{ returnTo: location.pathname + location.search + location.hash }} replace />;
  if (!auth.context?.businessId && location.pathname !== '/app/settings/company') return <Navigate to="/app/settings/company" replace />;
  return children;
}
