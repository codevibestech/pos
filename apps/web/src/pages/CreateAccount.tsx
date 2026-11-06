import { Link, Navigate } from 'react-router-dom';
import { SessionForm } from '@pos/ui';
import { useAuth } from '../platform/AuthProvider';
import { AuthStatus } from '../platform/AuthGate';
import { useAuthActions } from '../platform/useAuthActions';
import { BRAND } from '../config';

export default function CreateAccount() {
  const auth = useAuth();
  const actions = useAuthActions();
  if (auth.checking || auth.error || !auth.config) return <AuthStatus />;
  if (auth.session) return <Navigate to="/app/dashboard" replace />;
  if (!auth.config.registrationEnabled) return <main className="mx-auto max-w-md p-6"><p>Development password registration is not enabled.</p><Link to="/">Return to login</Link></main>;
  return <main className="flex min-h-dvh items-center justify-center bg-bg p-4 text-ink-body">
    <section className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-surface p-6 shadow-sm">
      <Link className="text-sm text-ink-muted" to="/">← Back to login</Link>
      <div><p className="text-sm font-semibold text-primary">{BRAND}</p><h1 className="mt-2 text-2xl font-semibold">Create account</h1></div>
      <SessionForm register config={auth.config} {...actions} />
    </section>
  </main>;
}
