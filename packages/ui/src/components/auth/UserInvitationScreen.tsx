import { useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { acceptUserInvitationSchema, memberIdParamsSchema, type AcceptUserInvitationInput, type DeviceInput } from "@pos/contracts";
import { uuidv7 } from "uuidv7";
import { Button } from "../Button.tsx";
import { WorkspaceTitle } from "../WorkspaceHeader.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { AuthStatus } from "./AuthGate.tsx";
import { useAuth } from "./AuthProvider.tsx";
import { SessionForm } from "./SessionForm.tsx";
import { useAuthActions, type AuthActions } from "./useAuthActions.ts";

export type UserInvitationOperations = AuthActions & {
  accept: (userId: string, id: string, input: AcceptUserInvitationInput) => Promise<string>;
  openBusiness: (userId: string, businessId: string) => Promise<unknown>;
  logout: () => Promise<void>;
};

export function UserInvitationScreen({ id, token, operations, platform }: {
  id: string | undefined;
  token: string | null;
  operations: UserInvitationOperations;
  platform?: DeviceInput["platform"];
}) {
  const auth = useAuth();
  const identity = memberIdParamsSchema.safeParse({ id });
  const request = useMemo(() => acceptUserInvitationSchema.safeParse({ token, mutationId: uuidv7() }), [id, token]);
  if (auth.checking || auth.error || !auth.config) return <AuthStatus />;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg p-4 text-ink-body">
      <section className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <WorkspaceTitle className="text-xl font-semibold">Business invitation</WorkspaceTitle>
        {!identity.success || !request.success ? (
          <>
            <p role="alert">This invitation link is incomplete. Ask the business owner for the full link.</p>
            <Link className="text-primary" to="/">Return to login</Link>
          </>
        ) : auth.context ? (
          <AcceptInvitation key={`${auth.context.userId}:${request.data.mutationId}`} userId={auth.context.userId}
            id={identity.data.id} request={request.data} operations={operations} />
        ) : <InvitationSignIn operations={operations} platform={platform} />}
      </section>
    </main>
  );
}

function InvitationSignIn({ operations, platform }: { operations: UserInvitationOperations; platform: DeviceInput["platform"] }) {
  const { config } = useAuth();
  const location = useLocation();
  const actions = useAuthActions(operations, location.pathname + location.hash, platform);
  const [register, setRegister] = useState(false);
  const [pending, setPending] = useState(false);
  const requestClose = useRef<() => void>(() => {});
  if (!config) return null;
  return (
    <>
      <p className="text-sm">Sign in with the mobile number the business owner invited.</p>
      <SessionForm key={String(register)} register={register} showRegistrationLink={false} config={config} {...actions}
        bindClose={(close) => { requestClose.current = close; }} onClose={() => setRegister((current) => !current)}
        onPendingChange={setPending} />
      {config.registrationEnabled && (
        <Button type="button" className="text-sm text-primary" disabled={pending} onClick={() => requestClose.current()}>
          {register ? "Return to login" : "Create a development account"}
        </Button>
      )}
    </>
  );
}

function AcceptInvitation({ userId, id, request, operations }: {
  userId: string;
  id: string;
  request: AcceptUserInvitationInput;
  operations: UserInvitationOperations;
}) {
  const action = useUIAction();
  const logout = useUIAction();
  const navigate = useNavigate();
  const [acceptedBusinessId, setAcceptedBusinessId] = useState("");
  const [error, setError] = useState("");
  const logoutIntent = useMemo(() => ({ userId }), [userId]);

  function accept() {
    void action.run(async () => {
      setError("");
      try {
        const business = acceptedBusinessId || await operations.accept(userId, id, request);
        setAcceptedBusinessId(business);
        await operations.openBusiness(userId, business);
        void navigate("/app/dashboard", { replace: true });
        return true;
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not open this business. Please try again.");
        return false;
      }
    }, request);
  }

  return (
    <>
      <p className="text-sm">{acceptedBusinessId
        ? "Invitation accepted. Open the business to continue."
        : "Accept with the account registered to the invited mobile number."}</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="primary" pending={action.pending} disabled={logout.pending} onClick={accept}>
          {acceptedBusinessId ? "Open business" : "Accept invitation"}
        </Button>
        {!acceptedBusinessId && <Button type="button" variant="neutral" pending={logout.pending} disabled={action.pending}
          onClick={() => { void logout.run(operations.logout, logoutIntent); }}>Use a different account</Button>}
      </div>
    </>
  );
}
