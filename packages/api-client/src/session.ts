import { createApiClient, ApiError, type TokenStorage } from "./index.ts";
import { sessionResponseSchema, type SessionResponse, type LoginInput, type RegisterInput, type CreateBusinessInput, type DeviceInput } from "@pos/contracts";

/** Platform supplies atomic persistence and an exclusive cross-tab lock. */
export function createSessionController(options: {
  baseUrl: string;
  read: () => SessionResponse | null;
  write: (session: SessionResponse | null) => void;
  exclusive: <T>(operation: () => Promise<T>) => Promise<T>;
  fetch?: typeof fetch;
  platform?: DeviceInput['platform'];
  rotation?: {
    assertReady: (session: SessionResponse) => Promise<void>;
    begin: (session: SessionResponse) => Promise<void>;
    complete: () => Promise<void>;
  };
}) {
  const save = (session: SessionResponse) => options.write(sessionResponseSchema.parse(session));
  const tokens: TokenStorage = {
    getAccessToken: async () => options.read()?.accessToken ?? null,
    getRefreshToken: async () => options.read()?.refreshToken ?? null,
    saveTokens: async (accessToken, refreshToken) => {
      const current = options.read();
      if (current) save({ ...current, accessToken, refreshToken });
    },
    clearTokens: async () => options.write(null),
  };
  const client = createApiClient({ baseUrl: options.baseUrl, tokens, ...(options.fetch ? { fetch: options.fetch } : {}),
    beforeRefresh: async () => { const current = options.read(); if (current) await options.rotation?.begin(current); },
    onRefreshRejected: async () => { await options.rotation?.complete(); },
    onSession: async session => { save(session); await options.rotation?.complete(); } });
  const checked = <T>(operation: () => Promise<T>) => options.exclusive(async () => {
    try {
      const current = options.read();
      if (current) await options.rotation?.assertReady(current);
      return await operation();
    }
    catch (error) {
      if (error instanceof ApiError && error.status === 401) options.write(null);
      throw error;
    }
  });
  const rotate = async (operation: () => Promise<SessionResponse>) => {
    const current = options.read();
    if (current) await options.rotation?.begin(current);
    try {
      const session = await operation(); save(session); await options.rotation?.complete(); return session;
    } catch (failure) {
      if (failure instanceof ApiError && failure.status < 500) await options.rotation?.complete();
      throw failure;
    }
  };
  return {
    config: client.auth.config,
    restore: () => checked(async () => {
      if (!options.read()) return null;
      const context = await client.account.me();
      const session = options.read();
      return session ? { session, context } : null;
    }),
    login: (input: LoginInput) => options.exclusive(async () => { const session = await client.auth.login(input); save(session); return session; }),
    register: (input: RegisterInput) => options.exclusive(async () => { const session = await client.auth.register(input); save(session); return session; }),
    requestRegistrationOtp: client.auth.requestRegistrationOtp,
    requestOtp: client.auth.requestOtp,
    verifyOtp: (phone: string, code: string) => options.exclusive(async () => { const session = await client.auth.verifyOtp({ phone, code, ...(options.platform ? { platform: options.platform } : {}) }); save(session); return session; }),
    switchBusiness: (businessId: string) => checked(async () => {
      const refreshToken = options.read()?.refreshToken;
      if (!refreshToken) throw new ApiError(401, "unauthorized", "Sign in again.");
      return rotate(() => client.auth.switchBusiness({ refreshToken, businessId, ...(options.platform ? { platform: options.platform } : {}) }));
    }),
    createBusiness: (input: CreateBusinessInput) => checked(async () => {
      const result = await client.account.createBusiness(input);
      const current = options.read();
      if (current) save({ ...current, businesses: [...current.businesses.filter(row => row.id !== result.business.id), result.business] });
      return result;
    }),
    reloadBusinesses: () => checked(async () => {
      const refreshToken = options.read()?.refreshToken;
      if (!refreshToken) throw new ApiError(401, 'unauthorized', 'Sign in again.');
      return rotate(() => client.auth.refresh(refreshToken));
    }),
    logout: () => options.exclusive(async () => {
      const token = options.read()?.refreshToken;
      try { if (token) await client.auth.logout(token); }
      finally { options.write(null); }
    }),
  };
}
