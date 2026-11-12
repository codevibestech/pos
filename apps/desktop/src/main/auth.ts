import { app, ipcMain, safeStorage } from 'electron'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ApiError, BusinessCreationError, InventoryItemSetupError, createBusinessCreationPersistence, createRotationJournal, createSessionController, createSessionPersistence, partyWorkspaceOperations, runInventoryWorkspaceOperation, SessionStorageError } from '@pos/api-client'
import type { DesktopAuthOperations, DesktopAuthResult } from '../authBridge'

declare const __POS_DESKTOP_API_URL__: string

function authStore() {
  const directory = app.getPath('userData')
  const file = (key: string) => join(directory, key)
  const requireEncryption = () => {
    if (!safeStorage.isEncryptionAvailable() ||
        (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
      throw new SessionStorageError()
    }
  }
  return {
    requireEncryption,
    getItem(key: string) {
      try {
        const data = readFileSync(file(key))
        requireEncryption()
        return safeStorage.decryptString(data)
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
        writeFileSync(temporary, safeStorage.encryptString(value), { mode: 0o600 })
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
  const controller = createSessionController({
    baseUrl,
    platform,
    rotation,
    creationStore,
    read: persistence.read,
    write: session => {
      persistence.write(session)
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

  function handle<Args extends unknown[], Value>(
    name: keyof DesktopAuthOperations, operation: (...args: Args) => Promise<Value>,
  ) {
    ipcMain.handle(`pos:auth:${name}`, async (event, ...args: Args): Promise<DesktopAuthResult<Value>> => {
      const frame = event.senderFrame
      if (!frame || frame.parent !== null || frame.url.split('#')[0] !== rendererUrl) {
        return { ok: false, message: 'Authentication is available only in the POS window.' }
      }
      try { return { ok: true, value: await operation(...args) } }
      catch (error) {
        if (error instanceof ApiError || error instanceof InventoryItemSetupError) {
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

  handle('config', controller.config)
  handle('restore', async () => {
    const restored = await controller.restore()
    return restored && { session: { businesses: restored.session.businesses }, context: restored.context }
  })
  handle('login', async (input: Parameters<DesktopAuthOperations['login']>[0]) => {
    store.requireEncryption()
    await controller.login({ ...input, platform })
  })
  handle('register', async (input: Parameters<DesktopAuthOperations['register']>[0]) => {
    store.requireEncryption()
    await controller.register({ ...input, platform })
  })
  handle('requestRegistrationOtp', async (phone: string) => { await controller.requestRegistrationOtp(phone) })
  handle('requestOtp', async (phone: string) => { await controller.requestOtp(phone) })
  handle('verifyOtp', async (phone: string, code: string) => {
    store.requireEncryption()
    await controller.verifyOtp(phone, code)
  })
  handle('switchBusiness', async (businessId: string) => {
    await controller.switchBusiness(businessId)
  })
  handle('businessCatalogs', controller.businessCatalogs)
  handle('businessProfile', controller.businessProfile)
  handle('saveBusinessProfile', controller.saveBusinessProfile)
  handle('businessCreationDraft', controller.businessCreationDraft)
  handle('completeBusinessCreation', async (input: Parameters<DesktopAuthOperations['completeBusinessCreation']>[0]) => {
    await controller.completeBusinessCreation(input)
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
    try { await controller.logout(); return true }
    catch (error) {
      if (error instanceof SessionStorageError) throw error
      // The controller clears local credentials even when server logout fails.
      return false
    }
  })
}
