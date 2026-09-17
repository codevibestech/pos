import { clearTokens, getAccessToken, getRefreshToken, saveTokens } from "../auth/storage";

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:3000";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

/**
 * Only ever called when the device is online and syncing.
 *
 * Nothing in the billing flow goes through here — screens read and write local
 * SQLite and return immediately. If this module is on the path of a user
 * action, that action now depends on the network, which is the one thing this
 * app is built not to do.
 */
export async function api<T>(
  path: string,
  init: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const { auth = true, ...rest } = init;

  const send = async (token: string | null) =>
    fetch(`${BASE_URL}${path}`, {
      ...rest,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...rest.headers,
      },
    });

  let response = await send(auth ? await getAccessToken() : null);

  // Access tokens last an hour; a device that has been offline will almost
  // always need one refresh on its first sync. Do it once, transparently.
  if (response.status === 401 && auth) {
    const refreshed = await refreshSession();
    if (!refreshed) throw new ApiError(401, "unauthorized", "Session expired");
    response = await send(refreshed);
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = (body as { error?: { code?: string; message?: string } }).error;
    throw new ApiError(response.status, error?.code ?? "error", error?.message ?? response.statusText);
  }

  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

/** Returns the new access token, or null if the session is truly gone. */
async function refreshSession(): Promise<string | null> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return null;

  const response = await fetch(`${BASE_URL}/auth/refresh`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });

  if (!response.ok) {
    // The server rejected it — expired, revoked, or flagged as reused. Any of
    // those mean this device must sign in again.
    await clearTokens();
    return null;
  }

  const session = (await response.json()) as { accessToken: string; refreshToken: string };
  await saveTokens(session.accessToken, session.refreshToken);
  return session.accessToken;
}
