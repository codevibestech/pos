import * as SecureStore from "expo-secure-store";

/**
 * Tokens live in the OS keystore (Keychain on iOS, EncryptedSharedPreferences
 * on Android) — never in AsyncStorage or SQLite.
 *
 * The refresh token is valid for 90 days and can mint access tokens for a whole
 * business, so it is the most sensitive thing on the device. Everything else we
 * store is a shop's own data; this is a credential.
 */
const REFRESH_KEY = "pos.refreshToken";
const ACCESS_KEY = "pos.accessToken";

export async function saveTokens(access: string, refresh: string): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_KEY, access, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }),
    SecureStore.setItemAsync(REFRESH_KEY, refresh, {
      // Never leaves this device, and never lands in an iCloud backup.
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }),
  ]);
}

export const getAccessToken = () => SecureStore.getItemAsync(ACCESS_KEY);
export const getRefreshToken = () => SecureStore.getItemAsync(REFRESH_KEY);

export async function clearTokens(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_KEY),
    SecureStore.deleteItemAsync(REFRESH_KEY),
  ]);
}
