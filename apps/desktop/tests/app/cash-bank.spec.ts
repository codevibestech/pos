import { test, expect, type Page } from '../playwright.ts'
import { randomUUID } from 'node:crypto'
import { createApiClient } from '@pos/api-client'
import { account, bridge, launch, login, startProxy, visit, waitReady, waitSynced, type Scope } from './fixtures.ts'

/** DWP-040: Cash & Bank works offline from the local workspace and uploads its entries. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
const cashBank = <T>(page: Page, scope: Scope, operation: string, args: unknown[]) =>
  bridge<T>(page, 'auth', 'cashBankRequest', { scope, operation, args })
type Summary = { accounts: { account: string; balancePaise: number }[]; totalPaise: number }

test('offline Cash & Bank entries show in balances and the screen, then upload', async ({}, info) => {
  test.setTimeout(90_000)
  const proxy = await startProxy(), owner = await account()
  const server = createApiClient({ baseUrl: 'http://127.0.0.1:3204', tokens: {
    getAccessToken: async () => owner.session.accessToken, getRefreshToken: async () => null, saveTokens: async () => {}, clearTokens: async () => {},
  } })
  const bankId = randomUUID()
  await server.bankAccounts.create({ id: bankId, mutationId: randomUUID(), name: 'Counter bank', details: null, upiId: null,
    openingEntry: { id: randomUUID(), amountPaise: 50_000, asOfDate: today() } })
  const app = await launch(info.outputPath('profile'))
  try {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await login(page, owner.phone)
    const scope = await waitReady(page)
    proxy.online = false
    const entry = (value: object) => cashBank(page, scope, 'createEntry', [{ id: randomUUID(), mutationId: randomUUID(), date: today(), ...value }])
    await entry({ kind: 'cash-opening', account: 'cash', amountPaise: 10_000 })
    await entry({ kind: 'transfer', account: 'cash', toAccount: bankId, amountPaise: 2_500, remarks: 'Deposit' })
    const local = await cashBank<Summary>(page, scope, 'summary', [])
    expect(local.accounts.map((row) => [row.account, row.balancePaise])).toEqual([['cash', 7_500], [bankId, 52_500]])

    // The shared screen reads the same local workspace while offline.
    await visit(page, '/app/cash-bank')
    await expect(page.getByText('₹600.00', { exact: false }).first()).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: /Add\/Reduce Money/ }).click({ timeout: 15_000 })
    await page.getByPlaceholder('0.00').fill('5', { timeout: 15_000 })
    await page.getByRole('button', { name: /^Save/ }).last().click({ timeout: 15_000 })
    await expect(page.getByText('Balance adjustment recorded.')).toBeVisible({ timeout: 15_000 })
    expect((await cashBank<Summary>(page, scope, 'summary', [])).accounts[0]!.balancePaise).toBe(8_000)

    proxy.online = true
    await waitSynced(page, scope)
    const saved = await server.cashBank.summary()
    expect(saved.accounts.map((row) => [row.account, row.balancePaise])).toEqual([['cash', 8_000], [bankId, 52_500]])
  } finally {
    await app.evaluate(({ app: electron }) => electron.exit(0))
    await proxy.close()
  }
})
