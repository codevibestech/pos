import { businessCreationCheckpointSchema, type BusinessCreationCheckpoint } from '@pos/contracts';
import { createSessionController, createSessionPersistence, createRotationJournal, SessionStorageError } from '@pos/api-client';

const key = 'pos.web.session.v1';
const changed = 'pos-session-change';
const persistence = createSessionPersistence(() => localStorage, key);
export const readSession = persistence.read;
const rotationKey = 'pos.web.rotation.v1';
const rotation = createRotationJournal(() => localStorage, rotationKey, async value => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
});
const creationKey='pos.web.business-creation.v1';
export const creationStore={
  read:():BusinessCreationCheckpoint|null=>{
    let raw:string|null
    try { raw=localStorage.getItem(creationKey) } catch { throw new SessionStorageError() }
    if(!raw)return null
    try { return businessCreationCheckpointSchema.parse(JSON.parse(raw)) }
    catch { throw new Error('Saved business creation recovery data is invalid. Check the existing business before starting another creation.') }
  },
  write:(value:BusinessCreationCheckpoint|null)=>{
    try { if(value)localStorage.setItem(creationKey,JSON.stringify(value));else localStorage.removeItem(creationKey); }
    catch { throw new SessionStorageError(); }
  },
};
export const sessionController = createSessionController({
  baseUrl: import.meta.env.VITE_API_URL || '/api',
  platform: 'web',
  creationStore,
  rotation,
  read: readSession,
  fetch: (url, init) => fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(20_000) }),
  write: session => {
    persistence.write(session);
    if (session === null) {
      try { localStorage.removeItem(rotationKey); } catch { throw new SessionStorageError(); }
    }
    window.dispatchEvent(new Event(changed));
  },
  exclusive: async operation => {
    if (!navigator.locks) return Promise.reject(new Error('This browser needs Web Locks support for safe persistent login. Use a current browser on HTTPS or localhost.'));
    return await navigator.locks.request('pos.web.session.v1', operation);
  },
});
export function observeSession(listener: () => void) {
  const storage = (event: StorageEvent) => { if (event.key === key || event.key === null) listener(); };
  window.addEventListener(changed, listener);
  window.addEventListener('storage', storage);
  return () => { window.removeEventListener(changed, listener); window.removeEventListener('storage', storage); };
}
