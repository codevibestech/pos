import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AccountContext, AuthConfig, SessionContextSnapshot, OfflineAccessView } from "@pos/contracts";

type SessionView =
  | { status: "checking" | "signed-out" | "expired"; session: null; context: null; error: "" }
  | {
      status: "ready" | "needs-business";
      session: SessionContextSnapshot["session"];
      context: AccountContext;
      offlineAccess?: OfflineAccessView;
      error: "";
    }
  | { status: "unavailable"; session: null; context: null; error: string };
interface AuthState {
  status: SessionView["status"];
  session: SessionContextSnapshot["session"] | null;
  context: AccountContext | null;
  offlineAccess: OfflineAccessView | null;
  config: AuthConfig | null;
  checking: boolean;
  canWrite: boolean;
  error: string;
  reload: () => Promise<void>;
}
const signedOut: SessionView = { status: "signed-out", session: null, context: null, error: "" };
const expired: SessionView = { ...signedOut, status: "expired" };
const checking: SessionView = { status: "checking", session: null, context: null, error: "" };
const AuthContext = createContext<AuthState | null>(null);
export interface AuthSessionSource {
  config(): Promise<AuthConfig>;
  restore(): Promise<SessionContextSnapshot | null>;
  observe?(
    listener: (change: {
      signedOut?: boolean;
      expired?: boolean;
      background?: boolean;
      error?: string;
    }) => void,
  ): () => void;
}

export function AuthProvider({
  children,
  source,
  queries,
}: {
  children: ReactNode;
  source: AuthSessionSource;
  queries?: { cancelQueries(): Promise<unknown>; clear(): void };
}) {
  const [view, setView] = useState<SessionView>(checking);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const configRequest = useRef<Promise<AuthConfig> | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const pending = useRef(false);
  const mounted = useRef(false);
  const scope = useRef("");
  const revision = useRef(0);
  const reload = useCallback(
    (background = false): Promise<void> => {
      if (running.current) return running.current;
      if (!background) setView(checking);
      const task = (async () => {
        let rejected = false;
        do {
          pending.current = false;
          const attempt = revision.current;
          try {
            configRequest.current ??= source
              .config()
              .then((value) => {
                if (mounted.current) setConfig(value);
                return value;
              })
              .catch((error) => {
                configRequest.current = null;
                throw error;
              });
            const [, restored] = await Promise.all([configRequest.current, source.restore()]);
            if (!mounted.current) return;
            if (pending.current || attempt !== revision.current) continue;
            const nextScope = restored
              ? `${restored.context.userId}:${restored.context.businessId}`
              : "";
            if (nextScope !== scope.current) {
              await queries?.cancelQueries();
              if (!mounted.current) return;
              if (pending.current || attempt !== revision.current) continue;
              queries?.clear();
              scope.current = nextScope;
            }
            setView(
              restored
                ? {
                    status: restored.context.businessId ? "ready" : "needs-business",
                    session: restored.session,
                    context: restored.context,
                    ...(restored.offlineAccess ? { offlineAccess: restored.offlineAccess } : {}),
                    error: "",
                  }
                : rejected
                  ? expired
                  : signedOut,
            );
          } catch (failure) {
            if (!mounted.current) return;
            const unauthorized =
              failure instanceof Error && "status" in failure && failure.status === 401;
            rejected ||= unauthorized;
            if (pending.current || attempt !== revision.current) continue;
            if (background && !unauthorized) return;
            setView(
              unauthorized
                ? expired
                : {
                    status: "unavailable",
                    session: null,
                    context: null,
                    error:
                      failure instanceof Error ? failure.message : "Unable to connect. Try again.",
                  },
            );
          }
        } while (pending.current);
      })();
      running.current = task.finally(() => {
        running.current = null;
      });
      return running.current;
    },
    [queries, source],
  );
  useEffect(() => {
    mounted.current = true;
    const stop = source.observe?.(
      ({ signedOut: ended, expired: sessionExpired, background, error }) => {
        revision.current++;
        pending.current = true;
        if (ended || error) {
          if (error || !running.current)
            setView(
              error
                ? { status: "unavailable", session: null, context: null, error }
                : sessionExpired
                  ? expired
                  : signedOut,
            );
          scope.current = "";
          void queries?.cancelQueries();
          queries?.clear();
          if (error || !running.current) return;
        }
        void reload(background);
      },
    );
    void reload();
    return () => {
      mounted.current = false;
      revision.current++;
      pending.current = true;
      stop?.();
    };
  }, [queries, reload, source]);
  return (
    <AuthContext.Provider value={{ ...view, offlineAccess: 'offlineAccess' in view ? view.offlineAccess ?? null : null,
      canWrite: view.context?.role === 'owner' && (!('offlineAccess' in view) || view.offlineAccess?.canWrite !== false),
      config, checking: view.status === "checking", reload }}>
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("AuthProvider is required");
  return auth;
}
