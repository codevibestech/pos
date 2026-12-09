import { _electron, expect, type ElectronApplication, type Page } from '../playwright.ts'
import { createServer, request, type Server } from 'node:http'
import { once } from 'node:events'
import { randomInt, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { existsSync } from 'node:fs'

export const api = 'http://127.0.0.1:3204'
export const password = 'Disposable desktop test password'
const out = process.env.POS_DESKTOP_TEST_OUT!, electron = process.env.POS_DESKTOP_ELECTRON!

/** Launch the built app with its own profile (userData) so runs never touch a real install. */
export async function launch(profile: string): Promise<ElectronApplication> {
  return _electron.launch({
    executablePath: electron,
    args: [join(out, 'main/index.js'), '--user-data-dir=' + profile],
    env: { ...process.env, NODE_ENV: 'production' },
  })
}

/** Wait until Chromium has written the profile's `Local State` (it holds the safeStorage key). */
export async function waitForProfileKey(profile: string) {
  await expect.poll(() => existsSync(join(profile, 'Local State')), { timeout: 30_000, intervals: [500] }).toBe(true)
}

/** The desktop build talks to this proxy, which tests switch offline or use to lose responses. */
export async function startProxy() {
  let online = true
  let loseNext: string | null = null
  const lost: string[] = []
  const server: Server = createServer(async (req, res) => {
    if (!online) { req.socket.destroy(); return }
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const lose = loseNext !== null && req.url?.startsWith(loseNext)
    if (lose) loseNext = null
    const upstream = request({ host: '127.0.0.1', port: 3204, path: req.url, method: req.method, headers: req.headers }, response => {
      if (lose) { response.resume(); response.on('end', () => { lost.push(req.url!); req.socket.destroy() }); return }
      res.writeHead(response.statusCode ?? 502, response.headers)
      response.pipe(res)
    })
    upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() })
    upstream.end(Buffer.concat(chunks))
  })
  server.listen(3205, '127.0.0.1')
  await once(server, 'listening')
  return {
    set online(value: boolean) { online = value; if (!value) server.closeAllConnections() },
    get online() { return online },
    /** Forward the next request to this path but drop its response, as after a lost connection. */
    loseResponse(path: string) { loseNext = path },
    lost,
    close: () => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()) }),
  }
}

export const phone = () => `+91${randomInt(6_000_000_000, 9_999_999_999)}`
/** Register an owner with one business through the real API (development OTP). */
export async function account(name = 'Desktop acceptance shop') {
  const identity = phone(), businessId = randomUUID()
  const challenge = await fetch(api + '/auth/register/otp/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: identity }) })
  expect(challenge.status).toBe(202)
  const response = await fetch(api + '/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone: identity, password, platform: 'web', code: '123456', business: { id: businessId, name } }) })
  expect(response.status).toBe(201)
  const session = await response.json() as { accessToken: string; refreshToken: string }
  return { phone: identity, businessId, session }
}

export async function login(page: Page, identity: string) {
  await page.getByRole('button', { name: 'Login', exact: true }).first().click()
  await page.getByLabel('Mobile number').fill(identity)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('dialog', { name: 'Login', exact: true }).getByRole('button', { name: 'Login', exact: true }).click()
  await expect(page).toHaveURL(/#\/app\//)
}

export type Scope = { userId: string; businessId: string }
type Bridge = { api: { auth: Record<string, (...args: unknown[]) => Promise<{ ok: boolean; value?: unknown; message?: string; status?: number; code?: string }>>; storage: { request(input: unknown): Promise<{ ok: boolean; value?: unknown; message?: string }> } } }
/** Call a preload bridge operation in the renderer and unwrap its result. */
export async function bridge<T = unknown>(page: Page, area: 'auth' | 'storage', name: string, ...args: unknown[]): Promise<T> {
  const result = await page.evaluate(async ({ area, name, args }) => {
    const api = (window as unknown as Bridge).api
    return area === 'storage' ? api.storage.request(args[0]) : api.auth[name]!(...args)
  }, { area, name, args })
  if (!result.ok) throw Object.assign(new Error(result.message ?? 'Bridge call failed'), { status: (result as { status?: number }).status, code: (result as { code?: string }).code })
  return result.value as T
}
export async function scopeOf(page: Page): Promise<Scope> {
  const restored = await bridge<{ context: Scope | null } | null>(page, 'auth', 'restore')
  if (!restored?.context?.businessId) throw new Error('No selected business')
  return { userId: restored.context.userId, businessId: restored.context.businessId }
}
export type Status = { pendingCount: number; conflictCount: number; bootstrapComplete: boolean; requiresOnlineValidation: boolean }
export const status = (page: Page, scope: Scope) => bridge<Status>(page, 'storage', 'request', { operation: 'status', scope })
/** Wait until this business can work offline: enrolled grant and a completed download. */
export async function waitReady(page: Page) {
  let scope: Scope | null = null
  await expect.poll(async () => {
    try { scope = await scopeOf(page); return (await status(page, scope)).bootstrapComplete } catch { return false }
  }, { timeout: 60_000, intervals: [500] }).toBe(true)
  return scope!
}
/** Wait for the sync worker to upload every queued command (retrySync nudges it). */
export async function waitSynced(page: Page, scope: Scope) {
  await expect.poll(async () => {
    await bridge(page, 'storage', 'request', { operation: 'retrySync', scope }).catch(() => undefined)
    return (await status(page, scope)).pendingCount
  }, { timeout: 60_000, intervals: [1000] }).toBe(0)
}
/** Owner HTTP session for setting up or checking server data, like another device would. */
export async function ownerApi(identity: string) {
  const response = await fetch(api + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: identity, password, platform: 'web' }) })
  expect(response.status).toBe(200)
  const session = await response.json() as { accessToken: string }
  const call = async <T = unknown>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> => {
    const res = await fetch(api + path, { method, headers: { authorization: 'Bearer ' + session.accessToken, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
    return { status: res.status, json: (res.status === 204 ? null : await res.json()) as T }
  }
  return { call, session }
}
/** Navigate inside the hash router and let the route settle. */
export async function visit(page: Page, path: string) {
  await page.evaluate(target => { window.location.hash = target }, path)
  // Redirect routes may move on; only wait for the router to leave the previous page.
  await page.waitForLoadState('domcontentloaded')
  await page.locator('body').waitFor()
}
