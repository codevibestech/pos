import { ApiError } from './index.ts';
import { SessionStorageError } from './session-persistence.ts';
import type { SessionResponse } from '@pos/contracts';

interface JournalStore { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
/** Cross-tab lock ownership ends on page termination; a durable marker prevents token reuse afterwards. */
export function createRotationJournal(storage: () => JournalStore, key: string, fingerprint: (value: string) => Promise<string>) {
  const complete = async () => { try { storage().removeItem(key); } catch { throw new SessionStorageError(); } };
  const assertReady = async (session: SessionResponse) => {
    let raw: string | null;
    try { raw = storage().getItem(key); } catch { throw new SessionStorageError(); }
    if (raw === null) return;
    let saved: unknown;
    try { saved = JSON.parse(raw); } catch { saved = null; }
    const value = saved && typeof saved === 'object' && 'fingerprint' in saved ? saved.fingerprint : null;
    if (typeof value !== 'string' || value === await fingerprint(session.refreshToken)) {
      throw new ApiError(401, 'session_rotation_interrupted', 'A session update was interrupted. Sign in again.');
    }
    // The new token was saved before its originating page could remove the marker.
    await complete();
  };
  return {
    assertReady,
    begin: async (session: SessionResponse) => {
      await assertReady(session);
      const value = JSON.stringify({ fingerprint: await fingerprint(session.refreshToken) });
      try { storage().setItem(key, value); } catch { throw new SessionStorageError(); }
    },
    complete,
  };
}
