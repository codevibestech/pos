import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@pos/api-client';
import type { AccountContext, AuthConfig, SessionResponse } from '@pos/contracts';
import { observeSession, readSession, sessionController } from './session';

type SessionView =
  | { status: 'checking' | 'signed-out'; session: null; context: null; error: '' }
  | { status: 'ready' | 'needs-business'; session: SessionResponse; context: AccountContext; error: '' }
  | { status: 'unavailable'; session: null; context: null; error: string };
interface WebAuthState {
  status: SessionView['status'];
  session: SessionResponse | null;
  context: AccountContext | null;
  config: AuthConfig | null;
  checking: boolean;
  error: string;
  reload: () => Promise<void>;
}
const signedOut: SessionView = { status: 'signed-out', session: null, context: null, error: '' };
const checking: SessionView = { status: 'checking', session: null, context: null, error: '' };
const AuthContext = createContext<WebAuthState | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const queries = useQueryClient();
  const [view, setView] = useState<SessionView>(checking);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const configRequest = useRef<Promise<AuthConfig> | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const pending = useRef(false);
  const mounted = useRef(false);
  const scope = useRef('');
  const revision = useRef(0);
  const reload = useCallback((background = false): Promise<void> => {
    if (running.current) return running.current;
    if (!background) setView(checking);
    const task = (async () => {
      do {
        pending.current = false;
        const attempt = revision.current;
        try {
          configRequest.current ??= sessionController.config().then(value => {
            if (mounted.current) setConfig(value);
            return value;
          }).catch(error => { configRequest.current = null; throw error; });
          const [, restored] = await Promise.all([configRequest.current, sessionController.restore()]);
          if (!mounted.current) return;
          if (pending.current || attempt !== revision.current) continue;
          const nextScope = restored ? `${restored.context.userId}:${restored.context.businessId}` : '';
          if (nextScope !== scope.current) {
            await queries.cancelQueries();
            if (!mounted.current) return;
            if (pending.current || attempt !== revision.current) continue;
            queries.clear(); scope.current = nextScope;
          }
          setView(restored ? {
            status: restored.context.businessId ? 'ready' : 'needs-business',
            session: restored.session, context: restored.context, error: '',
          } : signedOut);
        } catch (failure) {
          if (!mounted.current) return;
          if (pending.current || attempt !== revision.current) continue;
          setView(failure instanceof ApiError && failure.status === 401 ? signedOut : {
            status: 'unavailable', session: null, context: null,
            error: failure instanceof Error ? failure.message : 'Unable to connect. Try again.',
          });
        }
      } while (pending.current);
    })();
    running.current = task.finally(() => { running.current = null; });
    return running.current;
  }, [queries]);
  useEffect(() => {
    mounted.current = true;
    let previous: SessionResponse | null = null;
    try { previous = readSession(); } catch { /* reload reports the storage failure. */ }
    const stop = observeSession(() => {
      let next: SessionResponse | null;
      try { next = readSession(); }
      catch (failure) {
        revision.current++;
        setView({ status: 'unavailable', session: null, context: null, error: failure instanceof Error ? failure.message : 'Session storage is unavailable.' });
        void queries.cancelQueries(); queries.clear(); return;
      }
      if (JSON.stringify(previous) === JSON.stringify(next)) return;
      const background = !!previous && !!next && previous.businessId === next.businessId;
      previous = next;
      revision.current++; pending.current = true;
      if (!next) { setView(signedOut); scope.current = ''; void queries.cancelQueries(); queries.clear(); }
      void reload(background);
    });
    void reload();
    return () => { mounted.current = false; revision.current++; pending.current = true; stop(); };
  }, [queries, reload]);
  return <AuthContext.Provider value={{ ...view, config, checking: view.status === 'checking', reload }}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('AuthProvider is required');
  return auth;
}
