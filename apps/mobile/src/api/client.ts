import { createApiClient } from "@pos/api-client";
import { clearTokens, getAccessToken, getRefreshToken, saveTokens } from "../auth/storage";

/** Platform adapter only. Transport, typed endpoints and refresh logic are shared. */
export const client = createApiClient({
  baseUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:3000",
  tokens: { clearTokens, getAccessToken, getRefreshToken, saveTokens },
});
export const api = client.api;
export { ApiError } from "@pos/api-client";
