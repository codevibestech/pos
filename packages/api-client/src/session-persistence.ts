import { sessionResponseSchema, type SessionResponse } from '@pos/contracts';

export interface SessionStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export class SessionStorageError extends Error {
  constructor() { super('Browser session storage is unavailable. Allow site storage and try again.'); this.name = 'SessionStorageError'; }
}
const unavailable = () => new SessionStorageError();

/** Inject storage access itself: obtaining a browser storage object can also throw. */
export function createSessionPersistence(storage: () => SessionStore, key: string) {
  return {
    read(): SessionResponse | null {
      let raw: string | null;
      try { raw = storage().getItem(key); } catch { throw unavailable(); }
      if (raw === null) return null;
      try { return sessionResponseSchema.parse(JSON.parse(raw)); }
      catch {
        try { storage().removeItem(key); } catch { throw unavailable(); }
        return null;
      }
    },
    write(session: SessionResponse | null): void {
      const value = session === null ? null : JSON.stringify(sessionResponseSchema.parse(session));
      try {
        const store = storage();
        if (value === null) store.removeItem(key); else store.setItem(key, value);
      } catch { throw unavailable(); }
    },
  };
}
