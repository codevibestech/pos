import type { LocalStorageErrorCode } from '@pos/contracts';

export class DesktopStorageError extends Error {
  readonly code: LocalStorageErrorCode;
  constructor(code: LocalStorageErrorCode, message: string, cause?: unknown) {
    super(message, { cause });
    this.code = code;
  }
}

export function storageFailure(error: unknown): DesktopStorageError {
  if (error instanceof DesktopStorageError) return error;
  if (error && typeof error === 'object' && 'status' in error && [401, 403].includes(Number(error.status)))
    return new DesktopStorageError('forbidden', 'Reconnect with the authorized account and business to access local storage.', error);
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (code === 'ENOSPC' || code === 'SQLITE_FULL')
    return new DesktopStorageError('storage_full', 'The disk is full. No local save was confirmed. Free space and retry the unchanged operation.', error);
  if (code === 'SQLITE_BUSY' || code === 'SQLITE_LOCKED')
    return new DesktopStorageError('storage_busy', 'Local storage is busy. Retry the unchanged operation.', error);
  return new DesktopStorageError('storage_unavailable', 'Local storage is unavailable. Existing files were retained for recovery.', error);
}
