import { api } from "../api/client";
import { db } from "../db/client";
import { newId } from "../lib/ids";
import { clearTokens, getRefreshToken, saveTokens } from "./storage";

export interface BusinessSummary {
  id: string;
  name: string;
  role: "owner" | "manager" | "staff";
}

interface SessionResponse {
  accessToken: string;
  refreshToken: string;
  businessId: string | null;
  businesses: BusinessSummary[];
}

/**
 * This device's stable id. Generated once and kept in SQLite, because the
 * server ties the invoice series (C1, C2…) to it — a device that forgets its
 * id gets a new series and starts numbering from 0001 again.
 */
export function deviceId(): string {
  const row = db.getFirstSync<{ device_id: string | null }>(
    "SELECT device_id FROM sync_state WHERE id = 1",
  );
  if (row?.device_id) return row.device_id;

  const id = newId();
  db.runSync("UPDATE sync_state SET device_id = ? WHERE id = 1", [id]);
  return id;
}

export async function requestOtp(phone: string): Promise<void> {
  await api("/auth/otp/request", {
    method: "POST",
    body: JSON.stringify({ phone }),
    auth: false,
  });
}

export async function verifyOtp(phone: string, code: string): Promise<SessionResponse> {
  const session = await api<SessionResponse>("/auth/otp/verify", {
    method: "POST",
    body: JSON.stringify({
      phone,
      code,
      deviceId: deviceId(),
      platform: "android",
    }),
    auth: false,
  });

  await persist(session);
  return session;
}

export async function switchBusiness(businessId: string): Promise<SessionResponse> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) throw new Error("Not signed in");

  const session = await api<SessionResponse>("/auth/switch-business", {
    method: "POST",
    body: JSON.stringify({ refreshToken, businessId }),
    auth: false,
  });

  await persist(session);
  return session;
}

export async function signOut(): Promise<void> {
  const refreshToken = await getRefreshToken();
  if (refreshToken) {
    // Best effort: if the device is offline the server keeps the token until it
    // expires, but the credential is gone from this device either way.
    await api("/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
      auth: false,
    }).catch(() => {});
  }
  await clearTokens();
}

export const isSignedIn = async (): Promise<boolean> => (await getRefreshToken()) !== null;

async function persist(session: SessionResponse): Promise<void> {
  // A brand-new user has no business yet and gets no tokens until they create one.
  if (!session.accessToken) return;

  await saveTokens(session.accessToken, session.refreshToken);
  db.runSync("UPDATE sync_state SET business_id = ? WHERE id = 1", [session.businessId]);
}
