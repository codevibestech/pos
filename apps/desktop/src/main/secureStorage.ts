import { safeStorage } from 'electron';
import { SessionStorageError } from '@pos/api-client';

export function requireDesktopEncryption() {
  if (!safeStorage.isEncryptionAvailable() ||
      (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text'))
    throw new SessionStorageError();
}

export const desktopProtection = {
  encrypt(value: string) { requireDesktopEncryption(); return safeStorage.encryptString(value); },
  decrypt(value: Buffer) { requireDesktopEncryption(); return safeStorage.decryptString(value); },
};
