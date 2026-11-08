import type { RegisterInput, SessionResponse } from "@pos/contracts";
import { client } from "../api/client";
import { db } from "../db/client";
import { newId } from "../lib/ids";
import { clearTokens, getRefreshToken, saveTokens } from "./storage";

export function getAuthConfig() {
  return client.auth.config();
}

export async function signInWithPassword(phone: string, password: string): Promise<SessionResponse> {
  const session = await client.auth.login({ phone, password, deviceId: deviceId(), platform: "android" });
  await persist(session);
  return session;
}

export const requestRegistrationOtp = client.auth.requestRegistrationOtp;

export async function registerWithPassword(input: RegisterInput): Promise<SessionResponse> {
  assertLocalBusiness(input.business.id);
  const session = await client.auth.register({ ...input, deviceId: deviceId(), platform: "android" });
  await persist(session);
  return session;
}

export async function createFirstBusiness(name: string, stateCode: number): Promise<SessionResponse> {
  const { business } = await client.account.createBusiness({ id: newId(), name, stateCode });
  return switchBusiness(business.id);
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
  await client.auth.requestOtp(phone);
}

export async function verifyOtp(phone: string, code: string): Promise<SessionResponse> {
  const session = await client.auth.verifyOtp({ phone, code, deviceId: deviceId(), platform: "android" });

  await persist(session);
  return session;
}

export async function switchBusiness(businessId: string): Promise<SessionResponse> {
  assertLocalBusiness(businessId);
  const refreshToken = await getRefreshToken();
  if (!refreshToken) throw new Error("Not signed in");

  const session = await client.auth.switchBusiness({ refreshToken, businessId, deviceId: deviceId(), platform: "android" });

  await persist(session);
  return session;
}

export async function signOut(): Promise<void> {
  const refreshToken = await getRefreshToken();
  if (refreshToken) {
    // Best effort: if the device is offline the server keeps the token until it
    // expires, but the credential is gone from this device either way.
    await client.auth.logout(refreshToken).catch(() => {});
  }
  await clearTokens();
}

const localBusiness = () => db.getFirstSync<{ business_id: string | null }>(
  "SELECT business_id FROM sync_state WHERE id = 1",
)?.business_id ?? null;

export const isSignedIn = async (): Promise<boolean> => (await getRefreshToken()) !== null && localBusiness() !== null;
export const needsBusinessSetup = async (): Promise<boolean> => (await getRefreshToken()) !== null && localBusiness() === null;

function assertLocalBusiness(businessId: string | null): void {
  const local = localBusiness();
  if (local && local !== businessId) {
    throw new Error("This installation has another business's local data. Business switching needs a separate local database.");
  }
}

async function persist(session: SessionResponse): Promise<void> {
  assertLocalBusiness(session.businessId);
  await saveTokens(session.accessToken, session.refreshToken);
  db.runSync("UPDATE sync_state SET business_id = ?, counter_code = ? WHERE id = 1", [session.businessId, session.counterCode]);
}
