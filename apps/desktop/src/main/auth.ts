import { app, ipcMain } from 'electron'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, openSync, fsyncSync, closeSync } from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { uuidv7 } from 'uuidv7'
import { ApiError, BusinessCreationError, InventoryItemSetupError, createBusinessCreationPersistence, createRotationJournal, createSessionController, createSessionPersistence, partyWorkspaceOperations, runInventoryWorkspaceOperation, downloadWorkspace, type WorkspaceDownloadTransport, SessionStorageError } from '@pos/api-client'
import type { AccountContext } from '@pos/contracts'
import type { DesktopAuthOperations, DesktopAuthResult } from '../authBridge'
import { desktopProtection, requireDesktopEncryption } from './secureStorage'
import { registerStorageHandlers } from './storage/ipc'
import { DesktopWorkspace } from './storage/workspace'
import { DesktopOfflineAccess } from './storage/offline'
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

  offline = new DesktopOfflineAccess({ controller, store, stateKey: `pos-offline.${endpoint}.v1`,
    businessId: () => persistence.read()?.businessId ?? null,
    publicKey: __POS_OFFLINE_GRANT_PUBLIC_KEY__, newId: uuidv7, wall: Date.now, monotonic: () => performance.now(),
    open: scope => DesktopWorkspace.open({ directory: app.getPath('userData'), baseUrl, scope, protection: desktopProtection }),
  })
  const access = offline
  let downloadContext: AccountContext | null = null
  let downloading = false
  const contextKey = (context: AccountContext | null) => JSON.stringify(context)
  async function runDownloads() {
    if (downloading || !downloadContext?.businessId || !downloadContext.deviceId) return
    const selected = downloadContext
    const key = contextKey(selected)
    downloading = true
    try {
      const local = <T>(work: (workspace: DesktopWorkspace) => T) => desktopExclusive(async () => {
        if (contextKey(downloadContext) !== key) throw new Error('Workspace selection changed')
        const workspace = await DesktopWorkspace.open({ directory: app.getPath('userData'), baseUrl,
          scope: { userId: selected.userId, businessId: selected.businessId! }, protection: desktopProtection })
        try { return work(workspace) } finally { workspace.close() }
      })
      const remote = <T>(work: (api: WorkspaceDownloadTransport) => Promise<T>) => {
        if (contextKey(downloadContext) !== key) return Promise.reject<T>(new Error('Workspace selection changed'))
        return controller.withBusiness(selected.userId, selected.businessId!, async (api, identity) => {
          if (identity.role !== selected.role || identity.deviceId !== selected.deviceId)
            throw new ApiError(403, 'download_scope_changed', 'Workspace authorization changed. Reopen this business online.')
          return work(api.sync)
        })
      }
      // Network I/O holds no SQLite handle or local-operation lock. Recheck selection before every commit.
      await downloadWorkspace({ newId: uuidv7, step: work => work({
        startDownload: request => remote(api => api.startDownload(request)),
        downloadPage: (id, offset) => remote(api => api.downloadPage(id, offset)),
      }, {
        downloadState: () => local(workspace => {
            const pending = workspace.downloadState().pending?.manifest
            if (pending && (pending.role !== selected.role || pending.deviceId !== selected.deviceId)) workspace.resetDownload()
            return workspace.downloadState()
        }),
        prepareDownload: request => local(workspace => workspace.prepareDownload(request)),
        beginDownload: manifest => local(workspace => {
          if (manifest.userId !== selected.userId || manifest.businessId !== selected.businessId || manifest.deviceId !== selected.deviceId || manifest.role !== selected.role)
            throw new Error('Download authorization did not match the selected workspace')
          workspace.beginDownload(manifest)
        }),
        stageDownload: page => local(workspace => workspace.stageDownload(page)),
        finishDownload: async () => { await remote(async () => {}); await local(workspace => workspace.finishDownload()) },
        resetDownload: () => local(workspace => workspace.resetDownload()),
      }) })
    } catch (error) {
      // Progress is durable. The next launch/reconnection/timer retries without touching pending work.
      if (error instanceof ApiError && ([401, 403].includes(error.status) ||
          (error.status === 409 && error.code === 'conflict' && contextKey(downloadContext) === key))) {
        downloadContext = null
        access.lockCurrent('revoked')
      }
    } finally {
      downloading = false
      if (downloadContext && contextKey(downloadContext) !== key) void runDownloads()
    }
  }
  async function restoreAccess() {
    const snapshot = await access.restore()
    downloadContext = snapshot && !snapshot.offlineAccess ? snapshot.context : null
    if (downloadContext) setImmediate(() => { void runDownloads() })
    return snapshot
  }
  const downloadTimer = setInterval(() => { void runDownloads() }, 30_000)
  downloadTimer.unref()
  app.once('before-quit', () => { downloadContext = null; clearInterval(downloadTimer) })

  registerStorageHandlers({ rendererUrl, directory: app.getPath('userData'), baseUrl,
    authorize: (scope, work, request) => desktopExclusive(() => access.authorizeStorage(scope, request?.operation ?? 'status', request?.operation === 'readRecord' ? request.entity : undefined, work)),
  })

  function handle<Args extends unknown[], Value>(
    name: keyof DesktopAuthOperations, operation: (...args: Args) => Promise<Value>,
  ) {
    ipcMain.handle(`pos:auth:${name}`, async (event, ...args: Args): Promise<DesktopAuthResult<Value>> => {
      const frame = event.senderFrame
      if (!frame || frame.parent !== null || frame.url.split('#')[0] !== rendererUrl) {
        return { ok: false, message: 'Authentication is available only in the POS window.' }
      }
      try { return { ok: true, value: await desktopExclusive(() => operation(...args)) } }
      catch (error) {
        if (error instanceof DesktopStorageError) return { ok: false, code: error.code, message: error.message }
        if (error instanceof ApiError || error instanceof InventoryItemSetupError) {
          if (error instanceof ApiError && [401, 403].includes(error.status)) access.lockCurrent('revoked')
          return { ok: false, ...(error.status !== undefined && { status: error.status }), message: error.message }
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
  handle('restore', restoreAccess)
  handle('offlineStatus', async () => { try { return await access.offlineStatus() } catch { return null } })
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
  handle('businessCatalogs', controller.businessCatalogs)
  handle('businessProfile', controller.businessProfile)
  handle('saveBusinessProfile', controller.saveBusinessProfile)
  handle('businessCreationDraft', controller.businessCreationDraft)
  handle('completeBusinessCreation', async (input: Parameters<DesktopAuthOperations['completeBusinessCreation']>[0]) => {
    await controller.completeBusinessCreation(input)
    access.clearSelection()
    await restoreAccess()
  })
  handle('partyRequest', async (...[scope, operation, args]: Parameters<DesktopAuthOperations['partyRequest']>) =>
    controller.withBusiness(scope.userId, scope.businessId, async api => {
      const operations = partyWorkspaceOperations(api.parties)
      if (typeof operation !== 'string' || !Object.hasOwn(operations, operation) || !Array.isArray(args)) {
        throw new ApiError(400, 'invalid_party_operation', 'This party operation is unavailable.')
      }
      return Reflect.apply(operations[operation], undefined, args) as Promise<unknown>
    }),
  )
  handle('inventoryRequest', async (...[scope, operation, args]: Parameters<DesktopAuthOperations['inventoryRequest']>) =>
    controller.withBusiness(scope.userId, scope.businessId, (api, identity) =>
      runInventoryWorkspaceOperation(api, identity.role === 'owner', operation, args)),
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
