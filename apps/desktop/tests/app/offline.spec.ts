import { test, expect, type ElectronApplication, type Page } from '../playwright.ts'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createApiClient } from '@pos/api-client'
import { SALES_INVOICES_PATH } from '@pos/contracts'
import { account, bridge, waitForProfileKey, launch, login, startProxy, status, visit, waitReady, waitSynced, type Scope } from './fixtures.ts'

/** DWP-036: offline issuance, crash/restart, numbering, lost responses, conflicts, isolation. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
function serverClient(accessToken: string) {
  return createApiClient({ baseUrl: 'http://127.0.0.1:3204', tokens: {
    getAccessToken: async () => accessToken, getRefreshToken: async () => null, saveTokens: async () => {}, clearTokens: async () => {},
  } })
}
async function shop(stockMilli: number, creditLimitPaise: number | null = null) {
  const owner = await account(), server = serverClient(owner.session.accessToken)
  const partyId = randomUUID(), itemId = randomUUID()
  await server.parties.create({ id: partyId, mutationId: randomUUID(), name: 'Acceptance buyer', stateCode: 29, creditLimitPaise })
  await server.items.create({ id: itemId, name: 'Acceptance stock', salePricePaise: 10001 })
  await server.inventory.openingStock({ mutationId: randomUUID(), itemId, godownId: 'main', date: today(), qtyMilli: stockMilli })
  return { owner, server, partyId, itemId }
}
const sale = (partyId: string, itemId: string, qtyMilli = 1000) => ({ operation: 'invoice.issue', input: {
  id: randomUUID(), mutationId: randomUUID(), kind: 'sale', partyId, supplyType: 'intra', date: today(), lines: [{ id: randomUUID(), itemId, qtyMilli }],
} })
const issue = async (page: Page, scope: Scope, intent: unknown) =>
  (await bridge<{ transaction: { id: string; number: string } }>(page, 'auth', 'financialRequest', { scope, operation: 'issue', args: [intent] })).transaction
/** Kill the app's whole process tree at once, like a power cut (no shutdown handlers run). */
async function crash(app: ElectronApplication) {
  const pid = app.process().pid!
  execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' })
  await expect.poll(() => { try { process.kill(pid, 0); return true } catch { return false } }).toBe(false)
}
async function open(profile: string) {
  const app = await launch(profile), page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  return { app, page }
}

test('offline invoices keep unique numbers through a crash and restart, then upload once despite a lost response', async ({}, info) => {
  const proxy = await startProxy(), { owner, server, partyId, itemId } = await shop(10_000)
  const profile = info.outputPath('profile')
  let app: ElectronApplication | null = null
  try {
    let { app: first, page } = await open(profile); app = first
    await login(page, owner.phone)
    let scope = await waitReady(page)
    proxy.online = false
    const one = await issue(page, scope, sale(partyId, itemId)), two = await issue(page, scope, sale(partyId, itemId))
    const prefix = one.number.slice(0, -4)
    expect(one.number).toMatch(/^INV\/[A-Z0-9]+\/\d{4}\/0001$/)
    expect(two.number).toBe(prefix + '0002')
    // A brand-new profile persists Chromium's safeStorage key ~10 s after first launch;
    // see DWP-036 notes. Real first sign-ins take longer than that, so wait for it.
    await waitForProfileKey(profile)
    // Abrupt exit right after a save: no graceful shutdown, no upload.
    await crash(first); app = null
    ;({ app, page } = await open(profile))
    scope = await waitReady(page)
    expect((await status(page, scope)).pendingCount).toBe(2)
    await visit(page, SALES_INVOICES_PATH)
    await expect(page.getByText(one.number)).toBeVisible()
    await expect(page.getByText(two.number)).toBeVisible()
    const three = await issue(page, scope, sale(partyId, itemId))
    expect(three.number).toBe(prefix + '0003')
    // Reconnect, but lose the reply to the first upload: the retry must not post twice.
    proxy.loseResponse('/sync/push')
    proxy.online = true
    await waitSynced(page, scope)
    expect(proxy.lost.length).toBeGreaterThan(0)
    const posted = (await server.transactions.list({ kind: 'sale' })).transactions.map(row => row.transaction.number).sort()
    expect(posted).toEqual([one.number, two.number, three.number])
  } finally { await app?.close().catch(() => undefined); await proxy.close() }
})

for (const change of ['stock', 'credit'] as const) test(`an offline sale that another device's ${change} change makes impossible goes to owner review with the issued document kept`, async ({}, info) => {
  const proxy = await startProxy(), { owner, server, partyId, itemId } = await shop(change === 'stock' ? 1000 : 10_000, 10_000_000)
  const { app, page } = await open(info.outputPath('profile'))
  try {
    await login(page, owner.phone)
    const scope = await waitReady(page)
    proxy.online = false
    const offline = await issue(page, scope, sale(partyId, itemId))
    // Meanwhile another device uses the last unit, or the owner removes the party's credit, online.
    if (change === 'stock') await server.inventory.adjustStock({ mutationId: randomUUID(), itemId, godownId: 'main', date: today(), qtyMilli: -1000 })
    else await server.parties.patch(partyId, { mutationId: randomUUID(), baseVersion: 1, changes: { creditLimitPaise: 0 } })
    proxy.online = true
    await expect.poll(async () => {
      await bridge(page, 'storage', 'request', { operation: 'retrySync', scope }).catch(() => undefined)
      return (await status(page, scope)).conflictCount
    }, { timeout: 60_000, intervals: [1000] }).toBeGreaterThan(0)
    const issues = await bridge<{ transaction: { number: string } }[]>(page, 'auth', 'financialRequest', { scope, operation: 'issues', args: [] })
    expect(issues.map(row => row.transaction.number)).toContain(offline.number)
    expect((await server.transactions.list({ kind: 'sale' })).transactions).toHaveLength(0)
  } finally { await app.close(); await proxy.close() }
})

test('a second account on the same PC cannot read or write the first account\'s business', async ({}, info) => {
  const proxy = await startProxy(), first = await shop(10_000), second = await account('Second acceptance shop')
  const { app, page } = await open(info.outputPath('profile'))
  try {
    await login(page, first.owner.phone)
    const firstScope = await waitReady(page)
    const sold = await issue(page, firstScope, sale(first.partyId, first.itemId))
    await bridge(page, 'auth', 'logout')
    await page.reload(); await page.waitForLoadState('domcontentloaded')
    await login(page, second.phone)
    const secondScope = await waitReady(page)
    expect(secondScope.businessId).toBe(second.businessId)
    // The renderer cannot name the other account's business, even with its exact scope.
    await expect(bridge(page, 'auth', 'financialRequest', { scope: firstScope, operation: 'issues', args: [] })).rejects.toThrow()
    await expect(bridge(page, 'auth', 'financialRequest', { scope: firstScope, operation: 'issue', args: [sale(first.partyId, first.itemId)] })).rejects.toThrow()
    await expect(bridge(page, 'storage', 'request', { operation: 'status', scope: firstScope })).rejects.toThrow()
    const own = await bridge<{ transaction: { number: string } }[]>(page, 'auth', 'financialRequest', { scope: secondScope, operation: 'issues', args: [] })
    expect(own.map(row => row.transaction.number)).not.toContain(sold.number)
    await visit(page, SALES_INVOICES_PATH)
    await expect(page.getByText(sold.number)).toHaveCount(0)
  } finally { await app.close(); await proxy.close() }
})
