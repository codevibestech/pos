import { app, ipcMain, BrowserWindow } from 'electron'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, openSync, fsyncSync, closeSync } from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { uuidv7 } from 'uuidv7'
import { definitiveWriteRejection, permitsOfflineFallback, LocalWorkspaceModel, localFinancialDocument, localFinancialOutput, FinancialValidationError, ApiError, BusinessCreationError, InventoryItemSetupError, createBusinessCreationPersistence, executeOnlineWorkspaceRequest, createRotationJournal, createSessionController, createSessionPersistence, executeLocalWorkspace, localWorkspacePermission, type LocalWorkspaceArea, downloadWorkspace, uploadWorkspaceCommands, type WorkspaceUploadTransport, type WorkspaceDownloadTransport, SessionStorageError } from '@pos/api-client'
import { desktopOnlineStoreRequestSchema, onlineStoreCacheKey, onlineOrderWriteAttemptSchema, type OnlineOrderWriteAttempt, financialPrintRequestSchema, financialIntentSchema, staffWorkspaceRequestSchema, quotationWorkspaceRequestSchema, cashBankWorkspaceRequestSchema, uuidSchema, financialWorkspaceRequestSchema, onlineWorkspaceRequestSchema, localWorkspaceScopeSchema, type AccountContext, type CommandReceipt, type LocalWorkspaceScope } from '@pos/contracts'
import type { DesktopAuthOperations, DesktopAuthResult } from '../authBridge'
import { desktopProtection, requireDesktopEncryption } from './secureStorage'
import { registerStorageHandlers } from './storage/ipc'
import { DesktopWorkspace } from './storage/workspace'
import { DesktopOfflineAccess } from './storage/offline'
import { DesktopConflictRecovery } from './storage/conflicts'
import { printFinancialSnapshot } from './financialPrint'
import { DesktopStorageError } from './storage/errors'

declare const __POS_DESKTOP_API_URL__: string
declare const __POS_OFFLINE_GRANT_PUBLIC_KEY__: string

function authStore() {
  const directory = app.getPath('userData')
  const file = (key: string) => join(directory, key)
  const requireEncryption = requireDesktopEncryption
  return {
    requireEncryption,
    getItem(key: string) {
      try {
        const data = readFileSync(file(key))
        requireEncryption()
        return desktopProtection.decrypt(data)
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return null
        throw error
      }
    },
    setItem(key: string, value: string) {
      requireEncryption()
      mkdirSync(directory, { recursive: true })
      const target = file(key)
      const temporary = target + '.tmp'
      try {
        writeFileSync(temporary, desktopProtection.encrypt(value), { mode: 0o600 })
        const fd = openSync(temporary, 'r+'); try { fsyncSync(fd) } finally { closeSync(fd) }
        renameSync(temporary, target)
      } finally {
        rmSync(temporary, { force: true })
      }
    },
    removeItem(key: string) { rmSync(file(key), { force: true }) },
  }
}

export function registerAuthHandlers(rendererUrl: string) {
  const store = authStore()
  const baseUrl = __POS_DESKTOP_API_URL__.replace(/\/$/, '')
  const endpoint = createHash('sha256').update(baseUrl).digest('hex').slice(0, 16)
  const persistence = createSessionPersistence(() => store, `pos-session.${endpoint}.v1`)
  const creationStore = createBusinessCreationPersistence(() => store, `pos-business-creation.${endpoint}.v1`)
  const rotationKey = `pos-rotation.${endpoint}.v1`
  const rotation = createRotationJournal(() => store, rotationKey, async token => createHash('sha256').update(token).digest('hex'))
  const platform = process.platform === 'win32' ? 'windows' : undefined
  let queue: Promise<unknown> = Promise.resolve()
  let desktopQueue: Promise<unknown> = Promise.resolve()
  const desktopExclusive = <T>(operation: () => Promise<T>) => {
    const next = desktopQueue.then(operation)
    desktopQueue = next.catch(() => {})
    return next
  }
  const changed = (scope: LocalWorkspaceScope) => {
    for (const window of BrowserWindow.getAllWindows()) window.webContents.send('pos:storage:changed', scope)
  }
  let connectionOnline = false
  let offline: DesktopOfflineAccess | undefined
  const controller = createSessionController({
    baseUrl,
    platform,
    rotation,
    creationStore,
    read: persistence.read,
    write: (session, reason) => {
      persistence.write(session)
      if (session === null && reason === 'expired') offline?.lockCurrent('revoked')
      if (session === null) {
        try { store.removeItem(rotationKey) } catch { throw new SessionStorageError() }
      }
    },
    exclusive: operation => {
      const next = queue.then(operation)
      queue = next.catch(() => {})
      return next
    },
    fetch: (url, init) => {
      const base = new URL(baseUrl)
      const target = new URL(String(url))
      if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password ||
          base.hash || base.search || target.origin !== base.origin || target.username ||
          target.password || target.hash) {
        throw new Error('Invalid desktop API URL')
      }
      return fetch(target, { ...init, redirect: 'error', signal: AbortSignal.timeout(20_000) })
    },
  })

  offline = new DesktopOfflineAccess({ financial:true, staff:true, quotation:true, cashBank:true, controller, store, stateKey: `pos-offline.${endpoint}.v1`,
    businessId: () => persistence.read()?.businessId ?? null,
    publicKey: __POS_OFFLINE_GRANT_PUBLIC_KEY__, newId: uuidv7, wall: Date.now, monotonic: () => performance.now(),
    open: scope => DesktopWorkspace.open({ directory: app.getPath('userData'), baseUrl, scope, protection: desktopProtection }),
  })
  const access = offline
  let onlineSnapshot: Awaited<ReturnType<typeof access.restore>> = null
  let downloadContext: AccountContext | null = null
  let downloading = false
  const contextKey = (context: AccountContext | null) => JSON.stringify(context)
  let syncTask:Promise<void>|null=null
  let completedDownloads=0, completedScope=''
  function runDownloads():Promise<void> {
    if(syncTask)return syncTask
    syncTask=runSyncPass().finally(()=>{syncTask=null})
    return syncTask
  }
  async function runSyncPass() {
    if (downloading || !downloadContext?.businessId || !downloadContext.deviceId) return
    const selected = downloadContext
    const key = contextKey(selected)
    downloading = true
    try {
      // Live validation/lease renewal runs outside the local-operation lock.
      const verified = await access.restore()
      await access.config(true)
      if (contextKey(downloadContext) !== key) return
      if (!verified || verified.context.userId !== selected.userId || verified.context.businessId !== selected.businessId || verified.context.role !== selected.role || verified.context.deviceId !== selected.deviceId) {
        downloadContext = verified?.context ?? null
        changed({ userId: selected.userId, businessId: selected.businessId! })
        return
      }
      const wasOnline = connectionOnline
      const businessesChanged = JSON.stringify(onlineSnapshot?.session.businesses) !== JSON.stringify(verified.session.businesses)
      if (!verified.offlineAccess) onlineSnapshot = verified
      const local = <T>(work: (workspace: DesktopWorkspace) => T) => desktopExclusive(async () => {
        if (contextKey(downloadContext) !== key) throw new Error('Workspace selection changed')
        const workspace = await DesktopWorkspace.open({ directory: app.getPath('userData'), baseUrl,
          scope: { userId: selected.userId, businessId: selected.businessId! }, protection: desktopProtection })
        try { return work(workspace) } finally { workspace.close() }
      })
      const remote = <T>(work: (api: WorkspaceDownloadTransport & WorkspaceUploadTransport) => Promise<T>) => {
        if (contextKey(downloadContext) !== key) return Promise.reject<T>(new Error('Workspace selection changed'))
        return controller.withBusiness(selected.userId, selected.businessId!, async (api, identity) => {
          if (identity.role !== selected.role || identity.deviceId !== selected.deviceId)
            throw new ApiError(403, 'download_scope_changed', 'Workspace authorization changed. Reopen this business online.')
          return work(api.sync)
        })
      }
      // Network I/O holds no SQLite handle or local-operation lock. Recheck selection before every commit.
      const refresh = () => downloadWorkspace({ newId: uuidv7, includeItemProvenance: true, includeFinancials: true, includeStaff: true, includeQuotations: true, includeCashBank: true, step: work => work({
        startDownload: request => remote(api => api.startDownload(request)),
        downloadPage: (id, offset) => remote(api => api.downloadPage(id, offset)),
      }, {
        downloadState: () => local(workspace => {
            const progress=workspace.downloadState().pending
            if(progress && (!progress.request.includeFinancials || !progress.request.includeStaff || !progress.request.includeQuotations || !progress.request.includeCashBank))workspace.resetDownload()
            const pending = workspace.downloadState().pending?.manifest
            if (pending && (pending.role !== selected.role || pending.deviceId !== selected.deviceId || !pending.includeItemProvenance || !pending.includeFinancials || !pending.includeStaff || !pending.includeQuotations || !pending.includeCashBank)) workspace.resetDownload()
            if (!workspace.downloadState().pending && workspace.localData().records.some(row => row.entity === 'legacy-invoice' && !('itemIds' in row.value))) workspace.resetDownload()
            return workspace.downloadState()
        }),
        prepareDownload: request => local(workspace => workspace.prepareDownload(request)),
        beginDownload: manifest => local(workspace => {
          if (manifest.userId !== selected.userId || manifest.businessId !== selected.businessId || manifest.deviceId !== selected.deviceId || manifest.role !== selected.role)
            throw new Error('Download authorization did not match the selected workspace')
          workspace.beginDownload(manifest)
        }),
        stageDownload: page => local(workspace => workspace.stageDownload(page)),
        finishDownload: async () => {
          const manifest = await local(workspace => workspace.downloadState().pending?.manifest)
          if (!manifest) throw new Error('Download manifest is unavailable')
          // Recheck the capture's epoch, expiry and device before publishing staged data.
          await remote(api => api.downloadPage(manifest.id, Math.max(0, Math.floor((manifest.rowCount - 1) / 200) * 200)))
          await local(workspace => workspace.finishDownload())
          if (manifest.datasets.length) changed({ userId: selected.userId, businessId: selected.businessId! })
        },
        resetDownload: () => local(workspace => workspace.resetDownload()),
      }) })
      await refresh()
      completedDownloads++; completedScope=selected.userId+":"+selected.businessId
      connectionOnline = true
      if (!wasOnline || businessesChanged) changed({ userId: selected.userId, businessId: selected.businessId! })
      if (selected.role === 'owner') {
        await uploadWorkspaceCommands({ now: Date.now,
          api: { push: input => remote(api => api.push(input)), command: id => remote(api => api.command(id)) },
          store: {
            readyCommands: now => local(workspace => workspace.readyCommands(now)),
            beginAttempt: (id, now) => local(workspace => workspace.beginAttempt(id, now)),
            acknowledge: receipt => local(workspace => {
              if (receipt.deviceId !== selected.deviceId) throw new Error('Command receipt device changed')
              workspace.acknowledge(receipt)
            }),
          },
        })
        await refresh()
      }
    } catch (error) {
      const becameOffline = connectionOnline
      connectionOnline = false
      if (becameOffline) changed({ userId: selected.userId, businessId: selected.businessId! })
      // Progress is durable. The next launch/reconnection/timer retries without touching pending work.
      if (error instanceof ApiError && ([401, 403].includes(error.status) ||
          (error.status === 409 && error.code === 'conflict' && contextKey(downloadContext) === key))) {
        downloadContext = null
        access.lockCurrent('revoked')
        changed({ userId: selected.userId, businessId: selected.businessId! })
      }
    } finally {
      downloading = false
      if (downloadContext && contextKey(downloadContext) !== key) setImmediate(()=>{void runDownloads()})
    }
  }
  async function restoreAccess() {
    let snapshot
    try { snapshot = await access.resume() }
    catch { snapshot = await access.restore() }
    downloadContext = snapshot?.context ?? null
    if (downloadContext) setImmediate(() => { void runDownloads() })
    if (snapshot?.offlineAccess?.reason === 'ready' && connectionOnline) {
      const { offlineAccess: _offlineAccess, ...online } = snapshot
      const cachedOnline = onlineSnapshot
      if (cachedOnline && cachedOnline.context.userId === snapshot.context.userId && cachedOnline.context.businessId === snapshot.context.businessId) {
        const selected = snapshot.session.businesses.find(row => row.id === snapshot.context.businessId)
        online.session = { businesses: cachedOnline.session.businesses.map(row => row.id === selected?.id ? { ...row, name: selected.name } : row) }
      }
      return online
    }
    return snapshot
  }
  const downloadTimer = setInterval(() => { void runDownloads() }, 30_000)
  downloadTimer.unref()
  app.once('before-quit', () => { downloadContext = null; clearInterval(downloadTimer) })

  const recovery = new DesktopConflictRecovery({newId:uuidv7,now:()=>new Date().toISOString(),
    local:(scope,permission,work)=>desktopExclusive(()=>access.withAccess(scope,permission,async(identity,workspace,permissions)=>work(identity,workspace,permissions))),
    refresh:async scope=>{
      await desktopExclusive(()=>access.withAccess(scope,'recovery.export',async()=>true))
      if(downloadContext?.userId!==scope.userId || downloadContext.businessId!==scope.businessId)throw new Error('Select this business and reconnect before reviewing changes.')
      const before=completedDownloads;await runDownloads()
      if(completedDownloads<=before || completedScope!==scope.userId+':'+scope.businessId)throw new Error('Could not refresh downloaded data. Reconnect and try again; saved work was retained.')
    },
    verify:(scope,ids)=>controller.withBusiness(scope.userId,scope.businessId,async(api,identity)=>{
      if(identity.role!=='owner' || !identity.deviceId)throw new Error('Current owner access and the original registered device are required.')
      const receipts:(CommandReceipt|null)[]=[];for(const id of ids)receipts.push((await api.sync.command(id)).receipt)
      return {deviceId:identity.deviceId,receipts}
    }),
  })
  registerStorageHandlers({ rendererUrl, directory: app.getPath('userData'), baseUrl, conflict:input=>recovery.request(input), onChanged:scope=>changed(scope), onRetry: () => { setImmediate(() => { void runDownloads() }) },
    authorize: (scope, work, request) => desktopExclusive(() => access.authorizeStorage(scope, request?.operation ?? 'status', request?.operation === 'readRecord' ? request.entity : undefined, work)),
  })

  function handle<Args extends unknown[], Value>(
    name: keyof DesktopAuthOperations, operation: (...args: Args) => Promise<Value>, exclusive = true,
  ) {
    ipcMain.handle(`pos:auth:${name}`, async (event, ...args: Args): Promise<DesktopAuthResult<Value>> => {
      const frame = event.senderFrame
      if (!frame || frame.parent !== null || frame.url.split('#')[0] !== rendererUrl) {
        return { ok: false, message: 'Authentication is available only in the POS window.' }
      }
      try { return { ok: true, value: await (exclusive ? desktopExclusive(() => operation(...args)) : operation(...args)) } }
      catch (error) {
        if(error instanceof FinancialValidationError)return {ok:false,status:error.status,code:error.code,message:error.message}
        if (error instanceof DesktopStorageError) return { ok: false, ...(error.code==='invalid_request'?{status:400}:error.code==='conflict'?{status:409}:['offline_expired','offline_permission_denied','bootstrap_required','clock_rollback'].includes(error.code)?{status:422}:{}), code: error.code, message: error.message }
        if (error instanceof ApiError || error instanceof InventoryItemSetupError) {
          if (error instanceof ApiError && [401, 403].includes(error.status)) access.lockCurrent('revoked')
          return { ok: false, ...(error.status !== undefined && { status: error.status }), ...(error instanceof ApiError ? { code: error.code } : {}), message: error.message }
        }
        if (error instanceof BusinessCreationError) return { ok: false, message: error.message }
        if (error instanceof SessionStorageError) {
          return { ok: false, message: 'Secure desktop session storage is unavailable. Unlock your system credential store and try again.' }
        }
        return { ok: false, message: 'Unable to complete the request. Check the POS API connection and try again.' }
      }
    })
  }

  handle('config', () => access.config())
  handle('onlineRequest', async (input: unknown) => {
    const request = onlineWorkspaceRequestSchema.parse(input)
    // Store writes need durable recovery and series numbers: only the online-store bridge sends them.
    if ((request.area === 'onlineStore' && request.operation === 'patch') || (request.area === 'onlineOrders' && ['cancel', 'invoice'].includes(request.operation)))
      throw new DesktopStorageError('invalid_request', 'Use Online Orders to change the store or orders.')
    if (request.area === 'account') return controller.withAccount(request.scope.userId, api => executeOnlineWorkspaceRequest(api, request))
    if (!request.scope.businessId) throw new DesktopStorageError('forbidden', 'Select the authorized business first.')
    return controller.withBusiness(request.scope.userId, request.scope.businessId, api => executeOnlineWorkspaceRequest(api, request))
  }, false)
  handle('restore', restoreAccess)
  handle('offlineStatus', async () => { try { return await access.offlineStatus() } catch { return null } })
  handle('refreshMemberships', async () => {
    await controller.reloadBusinesses()
    const snapshot = await access.restore()
    if (snapshot?.offlineAccess) throw new ApiError(0, 'connection_required', 'Reconnect to refresh business access.')
    onlineSnapshot = snapshot
    downloadContext = snapshot?.context ?? null
    if (snapshot?.context.businessId) changed({ userId: snapshot.context.userId, businessId: snapshot.context.businessId })
    if (downloadContext) setImmediate(() => { void runDownloads() })
  }, false)
  handle('login', async (input: Parameters<DesktopAuthOperations['login']>[0]) => {
    store.requireEncryption()
    downloadContext = null
    access.lockCurrent('signed-out')
    await controller.login({ ...input, platform })
    await restoreAccess()
  })
  handle('register', async (input: Parameters<DesktopAuthOperations['register']>[0]) => {
    store.requireEncryption()
    downloadContext = null
    access.lockCurrent('signed-out')
    await controller.register({ ...input, platform })
    await restoreAccess()
  })
  handle('requestRegistrationOtp', async (phone: string) => { await controller.requestRegistrationOtp(phone) })
  handle('requestOtp', async (phone: string) => { await controller.requestOtp(phone) })
  handle('verifyOtp', async (phone: string, code: string) => {
    store.requireEncryption()
    downloadContext = null
    access.lockCurrent('signed-out')
    await controller.verifyOtp(phone, code)
    await restoreAccess()
  })
  handle('switchBusiness', async (businessId: string) => {
    downloadContext = null
    await access.switchBusiness(businessId)
  })
  const runLocal = async (scopeInput: LocalWorkspaceScope, area: LocalWorkspaceArea, operation: string, args: unknown[]) => {
    const scope = localWorkspaceScopeSchema.parse(scopeInput)
    const permission = localWorkspacePermission(area, operation)
    const result = await access.withAccess(scope, permission, async (_identity, workspace, permissions, claims) =>
      workspace.localTransaction(() => executeLocalWorkspace({ area, operation, args, scope,
        // The signed grant names this device and its counter code; quotation numbers are issued from them.
        ...(claims.counterCode ? { device: { deviceId: claims.deviceId, counterCode: claims.counterCode } } : {}),
        now: new Date().toISOString(), newId: uuidv7, read: () => workspace.localData(), commit: save => {
          if (!permissions.includes(save.command.operation)) throw new DesktopStorageError('offline_permission_denied', 'This local operation is not permitted for this account.')
          workspace.commit(save)
        },
      })))
    if (!['workspace.read', 'party-bank.read'].includes(permission)) {
      changed(scope)
      if (area === 'business' && result && typeof result === 'object' && 'business' in result)
        access.updateBusinessName(scope, (result.business as { name: string }).name)
      setImmediate(() => { void runDownloads() })
    }
    return result
  }
  const selectedScope = () => {
    const scope = access.selectedScope()
    if (!scope) throw new DesktopStorageError('offline_not_enrolled', 'Select an enrolled business first.')
    return scope
  }
  handle('printFinancial',async input=>{
    const request=financialPrintRequestSchema.parse(input);
    const output=await access.withAccess(request.scope,'workspace.read',async(_identity,workspace)=>workspace.localTransaction(()=>{
      const model=new LocalWorkspaceModel(workspace.localData(),request.scope,new Date().toISOString(),uuidv7);
      return localFinancialOutput(localFinancialDocument(model,request.transactionId),request.issueId);
    }));
    return printFinancialSnapshot(output,request.operation);
  },false)
  handle("financialRequest", async (input) => {
    const request = financialWorkspaceRequestSchema.parse(input);
    if (
      ["issue", "preview", "issues", "issueDetail", "banks", "settings", "previewRevision"].includes(request.operation)
    ) {
      const intent =
        request.operation === "issue" ? financialIntentSchema.parse(request.args[0]) : null;
      const permission = intent
        ? (
            {
              "invoice.issue": "transaction.create",
              "payment.issue": "transaction.payment",
              "return.issue": "transaction.return",
              "payment.allocate": "transaction.allocate",
              "invoice.revise": "invoice.revise",
              "transaction.cancel": "transaction.cancel",
            } as const
          )[intent.operation]
        : "workspace.read";
      const result = await access.withAccess(
        request.scope,
        permission,
        async (identity, workspace, _permissions, claims) => {
          if (request.operation === "issue")
            return workspace.issueFinancial(intent, claims, new Date().toISOString(), uuidv7);
          if(request.operation==='previewRevision')return workspace.previewFinancialRevision(request.args[0],claims,new Date().toISOString(),uuidv7);
          if (request.operation === "preview")
            return workspace.previewFinancial(
              request.args[0],
              identity.deviceId!,
              new Date().toISOString(),
              uuidv7,
            );
          if (request.operation === "issues") return workspace.financialIssueHistory();
          if (request.operation === "issueDetail")
            return (
              workspace
                .financialIssueHistory()
                .find((row) => row.id === uuidSchema.parse(request.args[0])) ?? null
            );
          if (request.operation === "banks")
            return {
              bankAccounts: workspace
                .localData()
                .records.filter((row) => row.entity === "bank-account")
                .map((row) => row.value),
            };
          return {
            invoiceSettings:
              workspace.readRecord("invoice-settings", request.scope.businessId)?.value ?? null,
          };
        },
      );
      if (intent) {
        changed(request.scope);
        setImmediate(() => {
          void runDownloads();
        });
      }
      return result;
    }
    return runLocal(request.scope, "financials", request.operation, request.args);
  });
  handle('staffRequest', async (input) => {
    const request = staffWorkspaceRequestSchema.parse(input)
    return runLocal(request.scope, 'staff', request.operation, request.args)
  })
  // Manual quotations (DWP-039): local workspace with this device's own number series.
  handle('quotationRequest', async (input) => {
    const request = quotationWorkspaceRequestSchema.parse(input)
    return runLocal(request.scope, 'quotations', request.operation, request.args)
  })
  // Cash & Bank (DWP-040): balances derived from the local workspace; entries queue as uploads.
  handle('cashBankRequest', async (input) => {
    const request = cashBankWorkspaceRequestSchema.parse(input)
    return runLocal(request.scope, 'cashBank', request.operation, request.args)
  })
  // Online Orders (DWP-032–034): server-owned data. Reads fall back to the last encrypted copy;
  // writes and conversion stay online with one durable uncertain attempt, as on Web.
  const onlineAttempt = async (scope: LocalWorkspaceScope, input: OnlineOrderWriteAttempt, recovering: boolean) => {
    const attempt = onlineOrderWriteAttemptSchema.parse(input)
    const prior = recovering || await access.withAccess(scope, 'workspace.read', async (_identity, workspace) => workspace.beginOnlineAttempt(attempt))
    const finish = (work: (workspace: DesktopWorkspace) => void) => access.withAccess(scope, 'workspace.read', async (_identity, workspace) => workspace.localTransaction(() => work(workspace)))
    try {
      const result = await controller.withBusiness(scope.userId, scope.businessId, async api => {
        if (attempt.kind === 'settings') return api.onlineStore.patch(attempt.input)
        if (attempt.kind === 'cancel') return api.onlineOrders.cancel(attempt.id, attempt.input)
        return api.onlineOrders.invoice(attempt.id, attempt.input)
      })
      await finish(workspace => {
        if (attempt.kind === 'invoice') workspace.completeOnlineInvoiceNumber(attempt.id)
        workspace.clearOnlineAttempt()
      })
      if (attempt.kind === 'invoice') { changed(scope); setImmediate(() => { void runDownloads() }) }
      return result
    } catch (error) {
      if (!prior && definitiveWriteRejection(error)) { await finish(workspace => workspace.clearOnlineAttempt()); throw error }
      throw new ApiError(0, 'online_result_unconfirmed', (error instanceof Error ? error.message : 'The request did not finish.') +
        ' Result unconfirmed. Retry unchanged or reload Online Orders to recover the original request.')
    }
  }
  handle('onlineStoreRequest', async (input: unknown) => {
    const request = desktopOnlineStoreRequestSchema.parse(input)
    const scope = request.scope
    const local = <T>(work: (workspace: DesktopWorkspace) => T) => access.withAccess(scope, 'workspace.read', async (_identity, workspace) => workspace.localTransaction(() => work(workspace)))
    if (request.action === 'read') {
      const key = onlineStoreCacheKey(request.area, request.operation, request.args)
      try {
        const value = await controller.withBusiness(scope.userId, scope.businessId, api =>
          executeOnlineWorkspaceRequest(api, { area: request.area, operation: request.operation, scope, args: request.args }))
        // A failed cache write never hides a successful online read.
        try {
          await local(workspace => {
            workspace.writeOnlineCache(key, value, new Date().toISOString())
            // Free a held number once the order was invoiced or cancelled elsewhere.
            const order = request.area === 'onlineOrders' && request.operation === 'detail' && value && typeof value === 'object' && 'order' in value
              ? value.order as { id: string; status: string } : null
            const attempt = workspace.readOnlineAttempt()
            if (order && order.status !== 'open' && !(attempt?.kind === 'invoice' && attempt.id === order.id)) workspace.releaseOnlineInvoiceNumber(order.id)
          })
        } catch { /* cache is best effort */ }
        return { value, cachedAt: null }
      } catch (error) {
        if (!permitsOfflineFallback(error)) throw error
        const cached = await local(workspace => workspace.readOnlineCache(key)).catch(() => null)
        if (!cached) throw error
        return cached
      }
    }
    if (request.action === 'pending')
      return local(workspace => ({ attempt: workspace.readOnlineAttempt(), reservations: workspace.onlineReservations().filter(row => row.state === 'reserved') }))
    if (request.action === 'release') return local(workspace => workspace.releaseOnlineInvoiceNumber(request.orderId))
    if (request.action === 'recover') {
      const attempt = await local(workspace => workspace.readOnlineAttempt())
      if (!attempt) return null
      return onlineAttempt(scope, attempt, true)
    }
    if (request.action === 'write') return onlineAttempt(scope, request.attempt, false)
    // Conversion: hold this device's next series number for the order, then post online.
    const number = await access.withAccess(scope, 'transaction.create', async (_identity, workspace, _permissions, claims) =>
      workspace.reserveOnlineInvoiceNumber(request.orderId, request.request.invoice.date, claims, uuidv7))
    return onlineAttempt(scope, { kind: 'invoice', id: request.orderId, input: { ...request.request, number } }, false)
  }, false)
  handle('businessCatalogs', async () => {
    const scope = access.selectedScope()
    return scope ? runLocal(scope, 'business', 'businessCatalogs', []) : controller.businessCatalogs()
  })
  handle('businessProfile', async (businessId: string) => runLocal(selectedScope(), 'business', 'businessProfile', [businessId]))
  handle('saveBusinessProfile', async (businessId: string, input: Parameters<DesktopAuthOperations['saveBusinessProfile']>[1]) => runLocal(selectedScope(), 'business', 'saveBusinessProfile', [businessId, input]))
  handle('businessCreationDraft', () => creationStore.read() ? controller.businessCreationDraft() : Promise.resolve(null))
  handle('completeBusinessCreation', async (input: Parameters<DesktopAuthOperations['completeBusinessCreation']>[0]) => {
    await controller.completeBusinessCreation(input)
    access.clearSelection()
    await restoreAccess()
  })
  handle('partyRequest', async (...[scope, operation, args]: Parameters<DesktopAuthOperations['partyRequest']>) =>
    runLocal(scope, 'parties', operation, args),
  )
  handle('inventoryRequest', async (...[scope, operation, args]: Parameters<DesktopAuthOperations['inventoryRequest']>) =>
    runLocal(scope, 'inventory', operation, args),
  )
  handle('logout', async () => {
    downloadContext = null
    access.lockCurrent('signed-out')
    try { await controller.logout(); return true }
    catch (error) {
      if (error instanceof SessionStorageError) throw error
      // The controller clears local credentials even when server logout fails.
      return false
    }
  })
}
