import { BusinessCreationError, completeBusinessCreation, type BusinessCreationStore } from './business-creation.ts';
import { createApiClient, ApiError, type TokenStorage } from "./index.ts";
import { sessionResponseSchema, type AccountContext, type SessionResponse, type LoginInput, type RegisterInput, type CreateBusinessInput, type DeviceInput, type PatchAccountProfileInput, type PatchBusinessInput, type BusinessCreationDraft } from "@pos/contracts";

/** Platform supplies atomic persistence and an exclusive cross-tab lock. */
export function createSessionController(options: {
  baseUrl: string;
  read: () => SessionResponse | null;
  write: (session: SessionResponse | null, reason?: 'expired') => void;
  exclusive: <T>(operation: () => Promise<T>) => Promise<T>;
  fetch?: typeof fetch;
  platform?: DeviceInput['platform'];
  creationStore?: BusinessCreationStore;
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
    clearTokens: async () => options.write(null, 'expired'),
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
      if (error instanceof ApiError && error.status === 401 && options.read()) options.write(null, 'expired');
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
    accountProfile: (userId: string) => checked(async () => {
      const { profile } = await client.account.profile();
      if (profile.userId !== userId) throw new ApiError(409, 'conflict', 'Account changed. Reopen Account Settings.');
      return profile;
    }),
    saveAccountProfile: (userId: string, input: PatchAccountProfileInput) => checked(async () => {
      const identity = await client.account.me();
      if (identity.userId !== userId) throw new ApiError(409, 'conflict', 'Account changed. Reopen Account Settings.');
      const { profile } = await client.account.updateProfile(input);
      if (profile.userId !== userId) throw new ApiError(409, 'conflict', 'Profile response does not match the save target.');
      return profile;
    }),
    /** Account work is also valid before the user has joined or selected a business. */
    withAccount: <T>(userId: string, operation: (api: ReturnType<typeof createApiClient>) => Promise<T>) => checked(async () => {
      const identity = await client.account.me();
      if (identity.userId !== userId) throw new ApiError(409, 'conflict', 'Account changed. Reopen this screen before continuing.');
      return operation(client);
    }),
    /** Bind all tenant work to the actor and selected business under the rotation lock. */
    withBusiness: <T>(userId: string, businessId: string, operation: (api: ReturnType<typeof createApiClient>, identity: AccountContext) => Promise<T>) => checked(async () => {
      const current = options.read();
      if (!current || current.businessId !== businessId) throw new ApiError(409, 'conflict', 'Account or business changed. Reopen this screen before continuing.');
      const identity = await client.account.me();
      if (identity.userId !== userId || identity.businessId !== businessId) throw new ApiError(409, 'conflict', 'Account or business changed. Reopen this screen before continuing.');
      return operation(client, identity);
    }),
    businessCatalogs:()=>checked(client.businesses.catalogs),
    businessProfile:(businessId:string)=>checked(async()=>{
      if(options.read()?.businessId!==businessId)throw new ApiError(409,'conflict','Business changed. Reload before continuing.');
      const result=await client.businesses.current();
      if(result.business.id!==businessId)throw new Error('Business response does not match the selected business.');
      return result;
    }),
    saveBusinessProfile:(businessId:string,input:PatchBusinessInput)=>checked(async()=>{
      if(options.read()?.businessId!==businessId)throw new ApiError(409,'conflict','Business changed. Reload before saving.');
      const result=await client.businesses.patch(input);
      if(result.business.id!==businessId)throw new Error('Business response does not match the save target.');
      const current=options.read();
      if(current)save({...current,businesses:current.businesses.map(row=>row.id===businessId?{...row,name:result.business.name}:row)});
      return result;
    }),
    completeBusinessCreation:(input:BusinessCreationDraft)=>checked(async()=>{
      if(!options.creationStore)throw new Error('Creation recovery storage is required.');
      return completeBusinessCreation(input,{...options,checkpoint:options.creationStore});
    }),
    businessCreationDraft: () => checked(async () => {
      const checkpoint = options.creationStore?.read();
      if (!checkpoint) return null;
      const actor = await client.account.me();
      if (actor.userId !== checkpoint.userId) {
        throw new BusinessCreationError('A pending business draft belongs to another account. Sign in with that account to recover it.');
      }
      if (checkpoint.originalBusinessId && actor.businessId !== checkpoint.originalBusinessId) {
        throw new BusinessCreationError('Select the original business before retrying this creation draft.');
      }
      return checkpoint.input;
    }),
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
    switchBusiness: (businessId: string, expectedUserId?: string, device?: DeviceInput) => checked(async () => {
      if (expectedUserId !== undefined && (await client.account.me()).userId !== expectedUserId)
        throw new ApiError(409, 'conflict', 'Account changed. Reopen this screen before switching businesses.');
      const refreshToken = options.read()?.refreshToken;
      if (!refreshToken) throw new ApiError(401, "unauthorized", "Sign in again.");
      return rotate(() => client.auth.switchBusiness({ ...device, refreshToken, businessId, ...(options.platform ? { platform: options.platform } : {}) }));
    }),
    registerBusinessDevice: (userId: string, businessId: string, device: DeviceInput & { deviceId: string }) => checked(async () => {
      const current = options.read();
      if (!current || current.businessId !== businessId) throw new ApiError(409, 'conflict', 'Business changed. Reopen this screen.');
      const identity = await client.account.me();
      if (identity.userId !== userId || identity.businessId !== businessId) throw new ApiError(409, 'conflict', 'Account or business changed. Reopen this screen.');
      return rotate(() => client.auth.switchBusiness({ ...device, refreshToken: options.read()!.refreshToken, businessId, ...(options.platform ? { platform: options.platform } : {}) }));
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
