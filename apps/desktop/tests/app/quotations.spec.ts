import { test, expect, type Page } from '../playwright.ts'
import { randomUUID } from 'node:crypto'
import { createApiClient } from '@pos/api-client'
import { QUOTATIONS_PATH, SALES_INVOICES_PATH } from '@pos/contracts'
import { account, bridge, launch, login, startProxy, visit, waitReady, waitSynced, type Scope } from './fixtures.ts'

/** DWP-039 slice 2: quotations saved offline keep this device's numbers and upload with their conversion. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
const quote = <T>(page: Page, scope: Scope, operation: string, args: unknown[]) =>
  bridge<T>(page, 'auth', 'quotationRequest', { scope, operation, args })
type Saved = { id: string; number: string; version: number; status: string; invoiceId: string | null }

test('offline quotations keep device-series numbers and upload with their invoice conversion', async ({}, info) => {
  const proxy = await startProxy(), owner = await account()
  const server = createApiClient({ baseUrl: 'http://127.0.0.1:3204', tokens: {
    getAccessToken: async () => owner.session.accessToken, getRefreshToken: async () => null, saveTokens: async () => {}, clearTokens: async () => {},
  } })
  const partyId = randomUUID(), itemId = randomUUID()
  await server.parties.create({ id: partyId, mutationId: randomUUID(), name: 'Quotation buyer', stateCode: 29 })
  await server.items.create({ id: itemId, name: 'Quoted stock', salePricePaise: 10001 })
  await server.inventory.openingStock({ mutationId: randomUUID(), itemId, godownId: 'main', date: today(), qtyMilli: 5000 })
  const draft = {
    date: today(), expiresOn: '', party: { id: partyId, name: 'Quotation buyer', phone: '', address: '', shippingAddress: '', creditDays: 0 },
    shippingAddress: '', supplyType: 'intra',
    lines: [{ itemId, name: 'Quoted stock', unit: 'PCS', description: '', hsn: '', batch: '', manufacturedOn: '', expiresOn: '',
      qtyMilli: 1000, ratePaise: 10001, gstRateBp: 0, cessRateBp: 0, rateIsInclusive: false, discount: { type: 'amount', amountPaise: 0 } }],
    charges: [], discount: null, roundOff: false, manualRoundOffPaise: 0, notes: '', terms: '', preparedBy: '',
  }
  const app = await launch(info.outputPath('profile'))
  try {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await login(page, owner.phone)
    const scope = await waitReady(page)
    proxy.online = false
    const create = () => quote<Saved>(page, scope, 'create', [{ id: randomUUID(), mutationId: randomUUID(), draft }])
    const one = await create(), two = await create()
    expect(one.number).toMatch(/^QTN\/[A-Za-z0-9]+\/\d{4}\/0001$/)
    expect(two.number).toBe(one.number.slice(0, -4) + '0002')
    const invoice = (await bridge<{ transaction: { id: string } }>(page, 'auth', 'financialRequest', { scope, operation: 'issue', args: [{ operation: 'invoice.issue', input: {
      id: randomUUID(), mutationId: randomUUID(), kind: 'sale', partyId, supplyType: 'intra', date: today(), lines: [{ id: randomUUID(), itemId, qtyMilli: 1000 }],
    } }] })).transaction
    const converted = await quote<Saved>(page, scope, 'convert', [one.id, { mutationId: randomUUID(), baseVersion: 1, invoiceId: invoice.id }])
    expect(converted.status).toBe('converted')
    proxy.online = true
    await waitSynced(page, scope)
    const saved = await server.quotations.get(one.id)
    expect([saved.number, saved.status, saved.invoiceId]).toEqual([one.number, 'converted', invoice.id])
    expect((await server.quotations.get(two.id)).number).toBe(two.number)
    // After the download, local reads show the server's copy, including the account name in history.
    await expect.poll(async () => (await quote<{ versions: { actorName: string }[] }>(page, scope, 'get', [one.id])).versions[0]!.actorName,
      { timeout: 60_000, intervals: [1000] }).not.toBe('This device (not yet synced)')
  } finally {
    await app.close()
    await proxy.close()
  }
})

test('the Quotations screens show saved quotations and convert one through the Sales invoice editor', async ({}, info) => {
  test.setTimeout(90_000)
  const proxy = await startProxy(), owner = await account()
  const server = createApiClient({ baseUrl: 'http://127.0.0.1:3204', tokens: {
    getAccessToken: async () => owner.session.accessToken, getRefreshToken: async () => null, saveTokens: async () => {}, clearTokens: async () => {},
  } })
  const partyId = randomUUID(), itemId = randomUUID()
  await server.parties.create({ id: partyId, mutationId: randomUUID(), name: 'Screen buyer', stateCode: 29 })
  await server.items.create({ id: itemId, name: 'Screen stock', salePricePaise: 10001 })
  await server.inventory.openingStock({ mutationId: randomUUID(), itemId, godownId: 'main', date: today(), qtyMilli: 5000 })
  const app = await launch(info.outputPath('profile'))
  try {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await login(page, owner.phone)
    const scope = await waitReady(page)
    const saved = await quote<Saved>(page, scope, 'create', [{ id: randomUUID(), mutationId: randomUUID(), draft: {
      date: today(), expiresOn: '', party: { id: partyId, name: 'Screen buyer', phone: '', address: '', shippingAddress: '', creditDays: 0 },
      shippingAddress: '', supplyType: 'intra',
      lines: [{ itemId, name: 'Screen stock', unit: 'PCS', description: '', hsn: '', batch: '', manufacturedOn: '', expiresOn: '',
        qtyMilli: 2000, ratePaise: 12345, gstRateBp: 0, cessRateBp: 0, rateIsInclusive: false, discount: { type: 'amount', amountPaise: 0 } }],
      charges: [], discount: null, roundOff: false, manualRoundOffPaise: 0, notes: '', terms: '', preparedBy: '',
    } }])
    await visit(page, QUOTATIONS_PATH)
    await expect(page.getByText('Demo workspace')).toHaveCount(0)
    await page.getByRole('link', { name: 'View quotation ' + saved.number }).click({ timeout: 15_000 })
    await page.getByRole('button', { name: 'Convert to Invoice' }).click({ timeout: 15_000 })
    await expect(page.getByText('Converting quotation #' + saved.number)).toBeVisible({ timeout: 15_000 })
    // The quoted rate (₹123.45, not the item's ₹100.01) and supply type are what the invoice starts with.
    await expect(page.getByLabel('Price per item for Screen stock')).toHaveValue('123.45')
    // Stock is allocated the usual way: Add Item, then the godown quantity for the product.
    await page.getByRole('button', { name: 'Add Item' }).click({ timeout: 15_000 })
    await page.getByRole('button', { name: 'Set quantity for Screen stock' }).click({ timeout: 15_000 })
    await page.getByRole('button', { name: '+ Add', exact: true }).last().click({ timeout: 15_000 })
    await page.getByLabel(/^Quantity in /).first().fill('2', { timeout: 15_000 })
    await page.getByRole('button', { name: 'Save', exact: true }).last().click({ timeout: 15_000 })
    await page.getByRole('button', { name: /^Add to Bill/ }).click({ timeout: 15_000 })
    await expect(page.getByLabel('Price per item for Screen stock')).toHaveValue('123.45')
    await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 15_000 })
    await expect.poll(async () => (await quote<Saved>(page, scope, 'get', [saved.id])).status, { timeout: 30_000 }).toBe('converted')
    const converted = await quote<Saved>(page, scope, 'get', [saved.id])
    await expect(page).toHaveURL(new RegExp(SALES_INVOICES_PATH + '/view/' + converted.invoiceId!))
    await waitSynced(page, scope)
    expect((await server.quotations.get(saved.id)).invoiceId).toBe(converted.invoiceId)
  } finally {
    // The open invoice draft's unsaved-changes guard would block a normal window close.
    await app.evaluate(({ app: electron }) => electron.exit(0)).catch(() => undefined)
    await proxy.close()
  }
})
