import { expect, test, type Page } from '@playwright/test'
import { inventoryItemSchema, itemBatchStockSchema, itemPricingSchema, partyListEntrySchema, partySchema } from '@pos/contracts'
import { auditBusinessId, mockWorkspaceRequests } from './api-request-fixture'

const at = '2026-11-30T12:00:00.000Z'
const fixtureId = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`
test.use({ actionTimeout: 10000 })
const itemId = fixtureId(30)
const branchId = fixtureId(31)
const partyId = fixtureId(32)
const categoryId = fixtureId(33)
const serialId = fixtureId(34)
const dialog = (page: Page, name: string) => page.getByRole('dialog').filter({ has: page.getByRole('heading', { name, exact: true }) })

function fixtureItem(tracking: unknown = { mode: 'none' }) {
  return inventoryItemSchema.parse({
    id: itemId, businessId: auditBusinessId, name: 'Fixture item', sku: 'FIX-123', type: 'product', hsn: '8471', unit: 'PCS',
    salePricePaise: 40000, purchasePricePaise: 30000, gstRateBp: 1800, cessRateBp: 0, priceIsInclusive: 0,
    lowStockAtMilli: null, version: 1, createdAt: at, updatedAt: at, deletedAt: null, stockQtyMilli: 5000, lowStock: false, tracking,
  })
}

async function catalogue(page: Page, getItem: () => ReturnType<typeof fixtureItem>, responses: Record<string, unknown> = {}) {
  await mockWorkspaceRequests(page, {
    '/api/inventory/balances': { itemId, totalQtyMilli: 0, balances: [] },
    '/api/inventory/movements': { movements: [], nextOffset: null },
    '/api/inventory/godowns': { godowns: [
      { id: 'main', name: 'Main Godown', address: null, version: 1, archived: false },
      { id: branchId, name: 'Branch Godown', address: null, version: 1, archived: false },
    ] },
    ...responses,
  })
  const queries: URLSearchParams[] = []
  await page.route('**/api/inventory/items/search?*', async route => {
    const query = new URL(route.request().url()).searchParams
    queries.push(query)
    const sku = query.get('sku')
    const items = query.get('status') === 'archived' || (sku && sku.toUpperCase() !== getItem().sku) ? [] : [getItem()]
    await route.fulfill({ json: { items, totalCount: items.length, page: 1, perPage: Number(query.get('perPage') ?? 25) } })
  })
  return queries
}

test('Items has one search focus border, scans an exact SKU and shows active categories', async ({ page }) => {
  const queries = await catalogue(page, fixtureItem, { '/api/items/categories': { categories: [
    { id: categoryId, name: 'Archived fixture category', archived: true, version: 3 },
    { id: fixtureId(35), name: 'Active fixture category', archived: false, version: 1 },
  ] } })
  await page.goto('/app/home/items')
  const search = page.getByRole('textbox', { name: 'Search items' })
  await search.focus()
  expect(await search.evaluate(input => ({ inner: getComputedStyle(input).borderTopColor,
    outer: getComputedStyle(input.parentElement!).borderTopColor, width: getComputedStyle(input.parentElement!).borderTopWidth,
    outline: getComputedStyle(input.parentElement!).outlineStyle }))).toMatchObject({ inner: 'rgba(0, 0, 0, 0)', width: '1px', outline: 'none' })
  await expect(page.getByRole('button', { name: 'Show Archived Items', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'More inventory actions' })).toHaveCount(0)
  const actions = page.getByRole('button', { name: 'Actions for Fixture item', exact: true })
  await actions.press('Enter')
  const menu = page.getByRole('group', { name: 'Actions for Fixture item options', exact: true })
  await expect(menu.getByRole('button', { name: 'Adjust Stock', exact: true })).toBeVisible()
  await expect(menu.getByRole('button', { name: 'Convert Stock to Batch', exact: true })).toHaveCount(0)
  await menu.getByRole('button', { name: 'Edit', exact: true }).focus()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(actions).toBeFocused()

  const bulk = page.getByRole('button', { name: 'Bulk Actions', exact: true })
  await bulk.click()
  const bulkOptions = page.getByRole('group', { name: 'Bulk Actions options' })
  await bulkOptions.getByText('Add Items', { exact: true }).click()
  await expect(bulkOptions.getByRole('button', { name: 'Bulk Add Items', exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(bulk).toBeFocused()

  await page.getByRole('button', { name: 'Show item categories' }).click()
  const categories = page.getByRole('dialog', { name: 'Item categories' })
  await expect(categories.getByRole('button', { name: /^Active fixture category/ })).toBeVisible()
  await expect(categories.getByRole('button', { name: /Archived|Restore/ })).toHaveCount(0)
  await search.locator('..').getByRole('button', { name: 'Scan Barcode' }).click()
  await expect(search).toBeFocused()
  await expect(dialog(page, 'Scan Barcode')).toHaveCount(0)
  await search.evaluate((input, keys) => {
    for (const key of keys) input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  }, [...'fix-123', 'Enter'])
  await expect(search).toHaveValue('fix-123')
  await expect.poll(() => queries.at(-1)?.get('sku')).toBe('fix-123')
  await expect(page.getByRole('heading', { name: 'Items', exact: true })).toBeVisible()
  await search.fill('Fixture')
  await expect.poll(() => queries.at(-1)?.get('search')).toBe('Fixture')
  expect(queries.at(-1)?.has('sku')).toBe(false)
  await page.getByRole('button', { name: 'Fixture item', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Fixture item', exact: true })).toBeVisible()
})

test('batch details save, edit, transfer and archive with server versions and godown balances', async ({ page }) => {
  let version = 1
  let batch: ReturnType<typeof itemBatchStockSchema.parse> | undefined
  await catalogue(page, () => ({ ...fixtureItem({ mode: 'batch', batches: [] }), version }))
  await page.route('**/api/inventory/batches?*', async route => route.fulfill({ json: { itemId, itemVersion: version, batches: batch ? [batch] : [] } }))
  const actions: string[] = []
  await page.route('**/api/inventory/batches', async route => {
    const input = route.request().postDataJSON()
    actions.push(input.action)
    expect(input.itemId).toBe(itemId)
    if (input.action === 'save') {
      expect(input.baseVersion).toBe(version)
      expect(input.batch.openingAllocations).toEqual([{ godownId: 'main', qtyMilli: 5000 }])
      batch = itemBatchStockSchema.parse({ ...input.batch, createdAt: at, totalQtyMilli: 5000, balances: [{ godownId: 'main', qtyMilli: 5000 }] })
      version++
    } else if (input.action === 'transfer') {
      expect(input).toMatchObject({ batchId: batch?.id, fromGodownId: 'main', toGodownId: branchId, qtyMilli: 2000 })
      batch = itemBatchStockSchema.parse({ ...batch, balances: [{ godownId: 'main', qtyMilli: 3000 }, { godownId: branchId, qtyMilli: 2000 }] })
    } else {
      expect(input).toMatchObject({ action: 'archive', batchId: batch?.id, baseVersion: version, writeOffStock: true })
      batch = itemBatchStockSchema.parse({ ...batch, archivedAt: at, totalQtyMilli: 0, balances: [] })
      version++
    }
    await route.fulfill({ status: 201, json: { batch, itemVersion: version, movements: [] } })
  })

  await page.goto(`/app/home/items?item=${itemId}`)
  await page.getByRole('button', { name: 'Add New Batch' }).click()
  const create = dialog(page, 'Create New Batch')
  await create.getByRole('textbox', { name: 'Batch Number' }).fill('LOT-01')
  await create.getByRole('combobox', { name: 'Opening Godown' }).selectOption('main')
  await create.getByRole('textbox', { name: 'Opening Stock (PCS)' }).fill('5')
  await create.getByRole('textbox', { name: 'Batch Sales Price' }).fill('25')
  await create.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('cell', { name: 'LOT-01', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Actions for LOT-01', exact: true }).click()
  await page.getByRole('button', { name: 'Edit Batch', exact: true }).click()
  const edit = dialog(page, 'Edit Batch')
  await edit.getByRole('textbox', { name: 'Batch Number' }).fill('LOT-02')
  await edit.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('cell', { name: 'LOT-02', exact: true })).toBeVisible()

  await page.getByRole('tab', { name: 'Godown', exact: true }).click()
  const batchMenu = page.getByRole('button', { name: 'Actions for LOT-02', exact: true })
  await batchMenu.click()
  await page.getByRole('button', { name: 'Transfer Batch', exact: true }).click()
  const transfer = dialog(page, 'Transfer Batch')
  await transfer.getByRole('combobox', { name: 'Transfer To' }).selectOption(branchId)
  await transfer.getByRole('textbox', { name: /^Quantity/ }).fill('2')
  await transfer.getByRole('button', { name: 'Transfer', exact: true }).click()
  await expect(page.getByText('Branch Godown · 2 PCS')).toBeVisible()

  await batchMenu.click()
  await page.getByRole('button', { name: 'Archive Batch', exact: true }).click()
  const archive = dialog(page, 'Archive Batch')
  await archive.getByRole('checkbox', { name: /Write off/ }).check()
  await archive.getByRole('button', { name: 'Archive', exact: true }).click()
  await expect(page.getByText('No matching batches.')).toBeVisible()
  await page.getByRole('combobox', { name: 'Filter batches' }).selectOption('archived')
  await expect(page.getByRole('row').filter({ hasText: 'LOT-02' })).toContainText('0 PCS')
  expect(actions).toEqual(['save', 'save', 'transfer', 'archive'])
})

for (const serialNumber of ['', 'SER-0001']) {
  test(`creates a serialized item with ${serialNumber ? 'one serial' : 'zero serials'} and ignores empty rows`, async ({ page }) => {
    await mockWorkspaceRequests(page)
    await page.route('**/api/items', async route => {
      const input = route.request().postDataJSON()
      const item = inventoryItemSchema.parse({ ...fixtureItem(), ...input, priceIsInclusive: input.priceIsInclusive ? 1 : 0, stockQtyMilli: 0 })
      await route.fulfill({ status: 201, json: { item } })
    })
    await page.goto('/app/home/items')
    await page.getByRole('button', { name: 'Create Item', exact: true }).click()
    const editor = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Save Item', exact: true }) })
    await editor.getByPlaceholder('Enter item name').fill('Serialized item')
    await editor.getByRole('switch', { name: /Enable Serialisation/ }).check()
    if (serialNumber) {
      await editor.getByRole('textbox', { name: 'Serial number 1', exact: true }).fill('   ')
      await editor.getByRole('button', { name: '+ Add New Serial Number' }).click()
      await editor.getByRole('textbox', { name: 'Serial number 2', exact: true }).fill(serialNumber)
    }

    const created = page.waitForResponse(response => response.url().endsWith('/api/items') && response.request().method() === 'POST')
    await editor.getByRole('button', { name: 'Save Item', exact: true }).click()
    const { tracking } = (await created).request().postDataJSON()
    expect(tracking.mode).toBe('serial')
    expect(tracking.serials.map((row: { number: string }) => row.number)).toEqual(serialNumber ? [serialNumber] : [])
    await expect(editor).toBeHidden()
  })
}

test('serialized item details show opening and current godowns and post selected serials', async ({ page }) => {
  const record = { id: serialId, number: 'SER-0001', openingGodownId: branchId }
  let posted = false
  await catalogue(page, () => fixtureItem({ mode: 'serial', serials: [record] }))
  await page.route('**/api/inventory/serials?*', async route => route.fulfill({ json: {
    itemId, serials: [{ ...record, status: posted ? 'available' : 'unposted', godownId: posted ? branchId : null }],
  } }))
  await page.route('**/api/inventory/serials', async route => {
    expect(route.request().postDataJSON()).toMatchObject({ itemId, serialIds: [serialId] })
    posted = true
    await route.fulfill({ status: 201, json: { movements: [] } })
  })
  await page.goto(`/app/home/items?item=${itemId}`)
  const row = page.getByRole('row').filter({ hasText: 'SER-0001' })
  await expect(row).toContainText('Opening stock pending')
  await row.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Post Opening Stock (1)' }).click()
  await dialog(page, 'Post Serial Opening Stock').getByRole('button', { name: 'Post Stock' }).click()
  await expect(row).toContainText('Available')
  await expect(row.getByRole('cell', { name: 'Branch Godown', exact: true })).toHaveCount(2)
  await expect(row.getByRole('checkbox')).toBeDisabled()
})

test('item pricing uses the returned version for wholesale and party price changes', async ({ page }) => {
  const party = partySchema.parse({ id: partyId, businessId: auditBusinessId, name: 'Fixture buyer', phone: null, gstin: null,
    address: null, stateCode: null, openingEntry: null, version: 1, createdAt: at, updatedAt: at, archivedAt: null })
  let pricing = itemPricingSchema.parse({ itemId, businessId: auditBusinessId, version: 0, wholesale: null, partyPrices: [], updatedAt: null, updatedByUserId: null })
  await catalogue(page, fixtureItem, { [`/api/parties/${partyId}`]: { party }, '/api/parties': { parties: [partyListEntrySchema.strip().parse(party)], page: 1, perPage: 25, totalCount: 1 } })
  await page.route(`**/api/items/${itemId}/pricing`, async route => {
    if (route.request().method() === 'PATCH') {
      const input = route.request().postDataJSON()
      expect(input.baseVersion).toBe(pricing.version)
      pricing = { ...pricing, wholesale: input.wholesale, version: pricing.version + 1 }
    }
    await route.fulfill({ json: { pricing } })
  })
  await page.route(`**/api/items/${itemId}/pricing/parties/${partyId}`, async route => {
    const { baseVersion, pricePaise, priceIncludesTax } = route.request().postDataJSON()
    expect(baseVersion).toBe(pricing.version)
    pricing = { ...pricing, version: pricing.version + 1, partyPrices: route.request().method() === 'PUT' ? [{ partyId, pricePaise, priceIncludesTax }] : [] }
    await route.fulfill({ json: { pricing } })
  })
  await page.goto(`/app/home/items?item=${itemId}`)
  await page.getByRole('button', { name: 'Wholesale & Party Pricing' }).click()
  await page.getByRole('button', { name: 'Set Wholesale Price' }).click()
  const wholesale = dialog(page, 'Wholesale Price')
  await wholesale.getByRole('textbox', { name: /^Price per/ }).fill('350')
  await wholesale.getByRole('textbox', { name: /^Minimum Quantity/ }).fill('10')
  await wholesale.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/Minimum 10 PCS/)).toBeVisible()
  expect(pricing.wholesale).toMatchObject({ pricePaise: 35000, minQtyMilli: 10000 })

  await page.getByRole('button', { name: 'Add Party Price' }).click()
  const rate = dialog(page, 'Party Price')
  await rate.getByRole('combobox', { name: 'Select Party' }).click()
  await page.getByRole('option', { name: 'Fixture buyer', exact: true }).click()
  await rate.getByRole('textbox', { name: /^Price per/ }).fill('325')
  await rate.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Fixture buyer' })).toContainText('325.00')
  await page.getByRole('button', { name: 'Remove Party Price' }).click()
  await dialog(page, 'Remove Party Price').getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.getByText('No party-specific prices set.')).toBeVisible()
  await page.getByRole('button', { name: 'Remove Wholesale Price' }).click()
  await dialog(page, 'Remove Wholesale Price').getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.getByText('No wholesale price set.')).toBeVisible()
  expect(pricing.version).toBe(4)
})
