import { createHash, createPublicKey, verify } from 'node:crypto';
import { permitsOfflineFallback, verifyOfflineGrant, type createSessionController } from '@pos/api-client';
import { advanceOfflineClock, offlineAccessView, offlineRegistrySchema, localSaveSchema, type AccountContext, type AuthConfig, type LocalWorkspaceScope, type OfflineAccessView, type OfflinePermission, type OfflineGrantClaims, type OfflineRegistry, type SessionContextSnapshot } from '@pos/contracts';
import type { DesktopWorkspace } from './workspace.ts';
import { DesktopStorageError } from './errors.ts';

type Controller = ReturnType<typeof createSessionController>;
type OnlineSession = NonNullable<Awaited<ReturnType<Controller['restore']>>>;
type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };
const scopeKey = (scope: LocalWorkspaceScope) => `${scope.userId}:${scope.businessId}`;

export class DesktopOfflineAccess {
  private readonly options: { financial?:true; staff?:true; quotation?:true; cashBank?:true; controller: Controller; businessId(): string | null; open(scope: LocalWorkspaceScope): Promise<DesktopWorkspace>; store: Store; stateKey: string; publicKey: string; newId(): string; wall(): number; monotonic(): number };
  private readonly anchors = new Map<string, number>();
  // Logout and selection changes cancel results from earlier asynchronous authorization.
  private authorizationGeneration = 0;
  private readonly verifier: { keyId: string; verify(data: string, signature: string): boolean } | null;
  constructor(options: DesktopOfflineAccess['options']) {
    this.options = options;
    if (!options.publicKey) this.verifier = null;
    else {
      try {
        const key = createPublicKey({ key: Buffer.from(options.publicKey, 'base64'), type: 'spki', format: 'der' });
        if (key.asymmetricKeyType !== 'ed25519') throw new Error();
        this.verifier = { keyId: createHash('sha256').update(key.export({ format: 'der', type: 'spki' })).digest('hex'),
          verify: (data, signature) => verify(null, Buffer.from(data), key, Buffer.from(signature, 'base64url')) };
      } catch { throw new DesktopStorageError('offline_locked', 'The configured offline verification key is invalid.'); }
    }
  }
  private state(): OfflineRegistry {
    const raw = this.options.store.getItem(this.options.stateKey);
    return offlineRegistrySchema.parse(raw ? JSON.parse(raw) : { version: 1, active: null, entries: [], config: null });
  }
  private save(state: OfflineRegistry) { this.options.store.setItem(this.options.stateKey, JSON.stringify(offlineRegistrySchema.parse(state))); }
  private assertAuthorization(generation: number) {
    if (generation !== this.authorizationGeneration)
      throw new DesktopStorageError('offline_locked', 'Workspace authorization changed. Reopen the selected account and business.');
  }
  private entry(state: OfflineRegistry, scope: LocalWorkspaceScope) { return state.entries.find(entry => scopeKey(entry.scope) === scopeKey(scope)); }
  private device(scope: LocalWorkspaceScope) {
    const state = this.state(); let entry = this.entry(state, scope);
    if (!entry) { entry = { scope, deviceId: this.options.newId(), grantId: null, clock: null, locked: null, summary: null }; state.entries.push(entry); this.save(state); }
    return entry.deviceId;
  }
  lockCurrent(reason: 'signed-out' | 'revoked') {
    this.authorizationGeneration++;
    // Remove the offline unlock capability before any fallible state rewrite or server logout.
    this.options.store.removeItem(this.options.stateKey + '.unlocked');
    const state = this.state();
    if (state.active) for (const entry of state.entries) if (entry.scope.userId === state.active.userId) entry.locked = reason;
    state.active = null; this.save(state); this.anchors.clear();
  }
  clearSelection() { this.authorizationGeneration++; const state = this.state(); state.active = null; this.save(state); }
  selectedScope() { return this.state().active; }
  resume() { return this.restoreLocal(); }
  updateBusinessName(scope: LocalWorkspaceScope, name: string) {
    const state=this.state(); const entry=this.entry(state,scope);
    if (entry?.summary) { entry.summary.name=name; this.save(state); }
  }
  async config(refresh = false): Promise<AuthConfig> {
    const cached = this.state().config;
    if (cached && !refresh) return cached;
    try { const config = await this.options.controller.config(); const state = this.state(); state.config = config; this.save(state); return config; }
    catch (error) { const config = this.state().config; if (!permitsOfflineFallback(error) || !config) throw error; return config; }
  }

  private async local(scope: LocalWorkspaceScope, generation = this.authorizationGeneration) {
    this.assertAuthorization(generation);
    if (!this.verifier) throw new DesktopStorageError('offline_not_enrolled', 'Local workspace access is not configured in this desktop build. Run pnpm offline:keys in the project root, restart the API, and restart or rebuild desktop with the matching public key.');
    const state = this.state(); const entry = this.entry(state, scope);
    if (!state.active || scopeKey(state.active) !== scopeKey(scope) || !entry?.grantId || !entry.clock || !this.verifier ||
        this.options.store.getItem(this.options.stateKey + '.unlocked') !== scope.userId)
      throw new DesktopStorageError('offline_not_enrolled', 'Connect and enroll this business before opening it offline.');
    if (entry.locked) throw new DesktopStorageError('offline_locked', 'Sign in online with the authorized account to recover this workspace. Saved work was retained.');
    const workspace = await this.options.open(scope);
    try {
      this.assertAuthorization(generation);
      const saved = workspace.readEnrollment(entry.deviceId);
      if (!saved || workspace.status().requiresOnlineValidation)
        throw new DesktopStorageError('offline_not_enrolled', 'Connect to authorize this recovered workspace. Saved work was retained.');
      const claims = await verifyOfflineGrant(saved.grant, { ...scope, deviceId: entry.deviceId, nonce: entry.grantId, keyId: this.verifier.keyId }, this.verifier.verify);
      this.assertAuthorization(generation);
      const anchorKey = `${scopeKey(scope)}:${entry.grantId}`;
      const monotonic = this.options.monotonic(); const previous = this.anchors.get(anchorKey) ?? monotonic;
      entry.clock = advanceOfflineClock(entry.clock, claims.issuedAt, this.options.wall(), monotonic - previous);
      this.anchors.set(anchorKey, monotonic);
      this.save(state); // Clock high-water survives SQLite backup/restore and process restart.
      const view = offlineAccessView(claims, entry.clock, workspace.status().bootstrapComplete);
      return { claims, view, workspace, config: saved.config, state };
    } catch (error) {
      try {
        if (generation === this.authorizationGeneration) this.options.store.removeItem(this.options.stateKey + '.unlocked');
      } finally { workspace.close(); }
      throw error;
    }
  }

  async offlineStatus(): Promise<OfflineAccessView | null> {
    const scope = this.state().active; if (!scope) return null;
    const local = await this.local(scope);
    try { return local.view; } finally { local.workspace.close(); }
  }
  private async restoreLocal(): Promise<SessionContextSnapshot> {
    const scope = this.state().active;
    if (!scope) throw new DesktopStorageError('offline_not_enrolled', 'Initial sign-in requires an online connection.');
    const local = await this.local(scope);
    try {
      const business=local.workspace.projectedRecord('business',scope.businessId);
      if (business && 'name' in business.value) {
        const entry=this.entry(local.state,scope);
        if (entry?.summary) entry.summary.name=business.value.name;
      }
      return { session: { businesses: local.state.entries.filter(entry => entry.scope.userId === scope.userId && entry.grantId && !entry.locked && entry.summary).map(entry => entry.summary!) },
        context: { ...scope, role: local.claims.role, deviceId: local.claims.deviceId }, offlineAccess: local.view };
    } finally { local.workspace.close(); }
  }

  private observeOnline(online: OnlineSession) {
    const state = this.state(); const { context } = online;
    if (state.active && state.active.userId !== context.userId)
      for (const entry of state.entries) if (entry.scope.userId === state.active.userId) entry.locked = 'signed-out';
    if (!context.businessId || !context.role) {
      if (state.active) { const previous = this.entry(state, state.active); if (previous) previous.locked = 'revoked'; }
      state.active = null;
    } else {
      const scope = { userId: context.userId, businessId: context.businessId };
      const entry = this.entry(state, scope);
      if (entry?.summary && entry.summary.role !== context.role) { entry.locked = 'revoked'; entry.grantId = null; }
      state.active = scope;
    }
    this.save(state);
  }

  private async enroll(online: OnlineSession, generation: number): Promise<OnlineSession> {
    this.assertAuthorization(generation);
    if (!this.verifier || !online.context.businessId || !online.context.role) return online;
    const scope = { userId: online.context.userId, businessId: online.context.businessId };
    const deviceId = this.device(scope);
    if (online.context.deviceId !== deviceId) {
      await this.options.controller.registerBusinessDevice(scope.userId, scope.businessId, { deviceId, deviceLabel: 'Windows POS workspace', platform: 'windows' });
      this.assertAuthorization(generation);
      const registered = await this.options.controller.restore();
      this.assertAuthorization(generation);
      if (!registered || registered.context.userId !== scope.userId || registered.context.businessId !== scope.businessId) throw new DesktopStorageError('offline_locked', 'The account changed during enrollment.');
      online = registered;
    }
    // Reuse a verified lease until its last day, unless policy/role/clock requires renewal.
    try {
      const local = await this.local(scope, generation);
      const remaining = local.claims.expiresAt * 1000 - this.entry(local.state, scope)!.clock!.effectiveTimeMs;
      local.workspace.close();
      if ((!this.options.financial || local.claims.financialVersion===1) && (!this.options.staff || local.claims.staffVersion===1) && (!this.options.quotation || local.claims.quotationVersion===1) && (!this.options.cashBank || local.claims.cashBankVersion===1) && remaining > 24 * 60 * 60 * 1000 && local.view.reason !== 'clock_rollback' && local.claims.role === online.context.role) return online;
    } catch { /* A fresh online grant is required, never a fabricated local authorization. */ }
    this.assertAuthorization(generation);
    const nonce = this.options.newId(); const started = this.options.monotonic();
    const envelope = await this.options.controller.withBusiness(scope.userId, scope.businessId, api => api.auth.offlineGrant({ deviceId, nonce, ...(this.options.financial?{financialVersion:1 as const}:{}), ...(this.options.staff?{staffVersion:1 as const}:{}), ...(this.options.quotation?{quotationVersion:1 as const}:{}), ...(this.options.cashBank?{cashBankVersion:1 as const}:{}) }));
    this.assertAuthorization(generation);
    const elapsed = Math.ceil(this.options.monotonic() - started);
    if (elapsed < 0 || elapsed > 60_000) throw new DesktopStorageError('offline_locked', 'Offline enrollment took too long. Reconnect and retry.');
    const claims = await verifyOfflineGrant(envelope, { ...scope, deviceId, nonce, keyId: this.verifier.keyId }, this.verifier.verify);
    this.assertAuthorization(generation);
    const config = this.state().config ?? await this.config();
    this.assertAuthorization(generation);
    const workspace = await this.options.open(scope);
    try {
      this.assertAuthorization(generation);
      workspace.saveEnrollment(deviceId, { grant: envelope, config });
    } finally { workspace.close(); }
    const state = this.state(); const entry = this.entry(state, scope)!; const wall = this.options.wall();
    entry.clock = { acceptedWallMs: wall, acceptedServerMs: claims.issuedAt * 1000 + elapsed, lastWallMs: wall, effectiveTimeMs: claims.issuedAt * 1000 + elapsed, blocked: false };
    entry.grantId = nonce; entry.locked = null; entry.summary = { id: scope.businessId, name: claims.businessName, role: claims.role };
    state.active = scope; this.save(state);
    this.options.store.setItem(this.options.stateKey + '.unlocked', scope.userId);
    this.anchors.set(`${scopeKey(scope)}:${nonce}`, this.options.monotonic());
    return online;
  }

  async restore(): Promise<SessionContextSnapshot | null> {
    const generation = this.authorizationGeneration;
    let online: Awaited<ReturnType<Controller['restore']>>;
    try { online = await this.options.controller.restore(); }
    catch (error) {
      this.assertAuthorization(generation);
      if (!permitsOfflineFallback(error)) { this.lockCurrent('revoked'); throw error; }
      return this.restoreLocal();
    }
    this.assertAuthorization(generation);
    if (!online) { this.lockCurrent('revoked'); return null; }
    const wanted = this.state().active;
    if (wanted && wanted.userId === online.context.userId && wanted.businessId !== online.context.businessId && online.session.businesses.some(business => business.id === wanted.businessId)) {
      await this.options.controller.switchBusiness(wanted.businessId, wanted.userId, { deviceId: this.device(wanted), platform: 'windows' });
      this.assertAuthorization(generation);
      online = await this.options.controller.restore();
      this.assertAuthorization(generation);
      if (!online) return null;
    }
    this.observeOnline(online);
    try { online = await this.enroll(online, generation); }
    catch (error) {
      this.assertAuthorization(generation);
      if (!permitsOfflineFallback(error)) { this.lockCurrent('revoked'); throw error; }
      // Enrollment can be temporarily unavailable while ordinary online access is valid.
    }
    this.assertAuthorization(generation);
    return { session: { businesses: online.session.businesses }, context: online.context };
  }

  async switchBusiness(businessId: string) {
    const generation = ++this.authorizationGeneration;
    const previous = this.state().active;
    if (previous) {
      const state=this.state(); state.active={userId:previous.userId,businessId}; this.save(state);
      try {
        const local=await this.local(state.active);
        try { if (local.workspace.status().bootstrapComplete) return; }
        finally { local.workspace.close(); }
      } catch { this.assertAuthorization(generation); /* Unenrolled or locked selections require live authorization below. */ }
      const current=this.state(); current.active=previous; this.save(current);
    }
    try {
      const online = await this.options.controller.restore();
      this.assertAuthorization(generation);
      if (!online) throw new DesktopStorageError('offline_locked', 'Sign in online before selecting a business.');
      const scope = { userId: online.context.userId, businessId };
      await this.options.controller.switchBusiness(businessId, scope.userId, { deviceId: this.device(scope), platform: 'windows' });
      this.assertAuthorization(generation);
      const state = this.state(); state.active = scope; this.save(state);
      await this.restore();
    } catch (error) {
      this.assertAuthorization(generation);
      if (!permitsOfflineFallback(error) || !previous) { if (!permitsOfflineFallback(error)) this.lockCurrent('revoked'); throw error; }
      const state = this.state(); state.active = { userId: previous.userId, businessId }; this.save(state);
      try { const local = await this.local(state.active); local.workspace.close(); }
      catch (failure) { this.assertAuthorization(generation); state.active = previous; this.save(state); throw failure; }
    }
  }

  async withAccess<T>(scope: LocalWorkspaceScope, permission: OfflinePermission, work: (identity: AccountContext, workspace: DesktopWorkspace, permissions: readonly OfflinePermission[], claims: OfflineGrantClaims) => Promise<T>): Promise<T> {
    const generation = this.authorizationGeneration;
    const local = await this.local(scope, generation);
    try {
      this.assertAuthorization(generation);
      if (!local.claims.permissions.includes(permission)) throw new DesktopStorageError('offline_permission_denied', 'This local operation is not permitted for this account.');
      const reading = ['workspace.read', 'party-bank.read', 'recovery.export'].includes(permission);
      if (!reading && !local.view.canWrite) throw new DesktopStorageError(local.view.reason === 'ready' ? 'offline_permission_denied' : local.view.reason, 'Reconnect and authorize this business before saving changes. Saved work was retained.');
      if (permission !== 'recovery.export' && !local.workspace.status().bootstrapComplete) throw new DesktopStorageError('bootstrap_required', 'Reconnect to finish downloading this business before using it offline.');
      return await work({ ...scope, role: local.claims.role, deviceId: local.claims.deviceId }, local.workspace, local.claims.permissions, local.claims);
    } finally { local.workspace.close(); }
  }

  async commit(scope: LocalWorkspaceScope, input: unknown) {
    const save = localSaveSchema.parse(input);
    return this.withAccess(scope, save.command.operation, async (_identity, workspace) => { workspace.commit(save); });
  }

  async authorizeStorage<T>(scope: LocalWorkspaceScope, operation: string, entity: string | undefined, work: (identity: AccountContext) => Promise<T>): Promise<T> {
    if (operation === 'syncStatus' || operation === 'retrySync')
      return this.withAccess(scope, operation === 'syncStatus' ? 'workspace.read' : 'recovery.export', async identity => work(identity));
    let authorized = false;
    try {
      if (this.options.businessId() !== scope.businessId) {
        const online = await this.options.controller.restore(); const active = this.state().active;
        if (!online || online.context.userId !== scope.userId || !active || scopeKey(active) !== scopeKey(scope))
          throw new DesktopStorageError('offline_locked', 'Select the authorized account and business first.');
        await this.options.controller.switchBusiness(scope.businessId, scope.userId, { deviceId: this.device(scope), platform: 'windows' });
      }
      return await this.options.controller.withBusiness(scope.userId, scope.businessId, async (_api, identity) => {
      authorized = true;
      // A known online demotion must invalidate older owner grants immediately.
      const state = this.state(); const entry = this.entry(state, scope);
      if (entry?.summary && entry.summary.role !== identity.role) { entry.locked = 'revoked'; this.save(state); }
      return work(identity);
    }); }
    catch (error) {
      if (authorized) throw error;
      if (!permitsOfflineFallback(error)) { if (error instanceof Error && 'status' in error && [401, 403].includes(Number(error.status))) this.lockCurrent('revoked'); throw error; }
      if (operation === 'restore') throw new DesktopStorageError('offline_locked', 'Restoring a recovery file requires online authorization.');
      const permission = operation === 'status' || operation === 'syncStatus' || operation === 'readRecord'
        ? (entity === 'party-bank' ? 'party-bank.read' : 'workspace.read') : 'recovery.export';
      if (operation === 'status') {
        const local = await this.local(scope);
        try { return await work({ ...scope, role: local.claims.role, deviceId: local.claims.deviceId }); } finally { local.workspace.close(); }
      }
      return this.withAccess(scope, permission, async identity => work(identity));
    }
  }
}
