import { WorkspaceTitle } from "../WorkspaceHeader.tsx";
import { useRef, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { type DeviceInput, authReturnDestination } from "@pos/contracts";
import { Drawer } from "../Drawer.tsx";
import LandingView from "../../workspace/Landing.tsx";
import { SessionForm } from "./SessionForm.tsx";
import { useAuth } from "./AuthProvider.tsx";
import { AuthStatus } from "./AuthGate.tsx";
import { useAuthActions, type AuthActions } from "./useAuthActions.ts";

interface AuthScreenProps {
  brand: string;
  actions: AuthActions;
  platform?: DeviceInput["platform"];
}

export function AuthLanding({ brand, actions: operations, platform }: AuthScreenProps) {
  const { session, config, checking, error, status } = useAuth();
  const location = useLocation();
  const [pending, setPending] = useState(false);
  const requestClose = useRef<() => void>(() => {});
  const destination = authReturnDestination(location.state?.returnTo);
  const actions = useAuthActions(operations, destination, platform);
  if (session) return <Navigate to={destination} replace />;
  if ((checking || error) && location.state?.returnTo) return <AuthStatus />;
  const formAvailable = !checking && !error && config !== null;
  const sessionExpired = status === "expired" || location.state?.sessionExpired === true;
  return (
    <LandingView
      brand={brand}
      currentUser={null}
      initiallyShowLogin={sessionExpired}
      renderLogin={({ open, onClose }) => (
        <Drawer
          open={open}
          onClose={formAvailable ? () => requestClose.current() : onClose}
          dismissDisabled={pending}
          title="Login"
        >
          {open &&
            (formAvailable ? (
              <>
                {sessionExpired && (
                  <p className="mb-4 text-sm text-ink-muted" role="status">
                    Your session has expired. Please sign in again.
                  </p>
                )}
                <SessionForm
                  config={config}
                  {...actions}
                  onPendingChange={setPending}
                  onClose={onClose}
                  bindClose={(handler) => {
                    requestClose.current = handler;
                  }}
                />
              </>
            ) : (
              <AuthStatus compact />
            ))}
        </Drawer>
      )}
    />
  );
}

export function AuthRegistration({ brand, actions: operations, platform }: AuthScreenProps) {
  const auth = useAuth();
  const actions = useAuthActions(operations, "/app/dashboard", platform);
  if (auth.checking || auth.error || !auth.config) return <AuthStatus />;
  if (auth.session) return <Navigate to="/app/dashboard" replace />;
  if (!auth.config.registrationEnabled)
    return (
      <main className="mx-auto max-w-md p-6">
        <p>Development password registration is not enabled.</p>
        <Link to="/">Return to login</Link>
      </main>
    );
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg p-4 text-ink-body">
      <section className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <Link className="text-sm text-ink-muted" to="/">
          ← Back to login
        </Link>
        <div>
          <p className="text-sm font-semibold text-primary">{brand}</p>
          <WorkspaceTitle className="mt-2 text-2xl font-semibold">Create account</WorkspaceTitle>
        </div>
        <SessionForm register config={auth.config} {...actions} />
      </section>
    </main>
  );
}
