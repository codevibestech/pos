import { test, expect, type Page } from '@playwright/test'
import { createTransactionPaymentSchema, createTransactionReturnSchema, createTransactionSchema, defaultInvoiceSettingsValues, partyListEntrySchema, inventoryListResponseSchema, postedTransactionSchema, previewInvoiceResponseSchema, type CreateTransactionInput } from '@pos/contracts'
import { calcInvoiceWithPricing } from '@pos/domain'
import { auditBusinessId, auditUserId, mockEditableParty } from './api-request-fixture'

const base = '/app/home/vouchers/sales_invoice'
const deviceId = '01900000-0000-7000-8000-000000000009'
const itemId = '01900000-0000-7000-8000-000000000008'
const stamp = '2026-11-28T00:00:00Z'

async function fixture(page: Page, failFirst = false, kind: 'sale' | 'purchase' = 'sale') {
  const purchase = kind === 'purchase'
  const listPath = purchase ? '/app/home/vouchers/purchase_record' : base
  const party = await mockEditableParty(page)
  await page.addInitScript(({ deviceId }) => {
    const saved = JSON.parse(localStorage.getItem('pos.web.session.v1')!)
    localStorage.setItem('pos.web.session.v1', JSON.stringify({ ...saved, deviceId, counterCode: 'C7' }))
  }, { deviceId })
  await page.route('**/api/account/me', route => route.fulfill({ json: { userId: auditUserId, businessId: auditBusinessId, role: 'owner', deviceId } }))
  const catalog = inventoryListResponseSchema.parse({ items: [{ id: itemId, businessId: auditBusinessId, name: 'Consultation', type: 'service', hsn: null, unit: 'UNT', salePricePaise: 10000, purchasePricePaise: 4000, gstRateBp: 1800, cessRateBp: 0, priceIsInclusive: 0, lowStockAtMilli: null, version: 1, createdAt: stamp, updatedAt: stamp, deletedAt: null, stockQtyMilli: 0, lowStock: false }], lowStockCount: 0 })
  await page.route('**/api/inventory/items/search?*', route => route.fulfill({ json: { items: catalog.items, page: 1, perPage: 25, totalCount: catalog.items.length } }))
  const previews: unknown[] = []
  const posts: CreateTransactionInput[] = []
  const control = { blockPreview: false, rejectPost: false, purchasePriceAfterPreview: undefined as number | undefined }
  let purchaseCatalogueRate = 4000
  const settlements = new Map<string, number>()
  const saved = new Map<string, ReturnType<typeof postedTransactionSchema.parse>>()
  function invoice(input: CreateTransactionInput) {
    const request = createTransactionSchema.parse(input)
    const calculated = calcInvoiceWithPricing(request.lines, request.supplyType, request)
    const { lines: amounts, pricing, ...totals } = calculated
    const {
      mutationId: _mutationId,
      roundOff: _roundOff,
      additionalCharges: _additionalCharges,
      invoiceDiscount: _invoiceDiscount,
      manualRoundOffPaise: _manualRoundOffPaise,
      ...facts
    } = request
    return postedTransactionSchema.parse({ ...facts, businessId: auditBusinessId, createdByUserId: auditUserId, deviceId,
      partyNameSnapshot: 'Editable audit party', partyGstinSnapshot: null, partyAddressSnapshot: null, sourceId: null,
      lines: request.lines.map((line, index) => ({ ...line, ...amounts[index], nameSnapshot: 'Consultation', hsnSnapshot: null, unitSnapshot: 'UNT', itemTypeSnapshot: 'service', sourceLineId: null })),
      ...(pricing ? { pricing } : {}), totals, balanceEffectPaise: totals.totalPaise, createdAt: stamp,
    })
  }
  function response(transaction: ReturnType<typeof invoice>) {
    const settledPaise = settlements.get(transaction.id) ?? (purchase ? transaction.payments.reduce((sum, payment) => sum + payment.amountPaise, 0) : 0)
    const remainingPaise = transaction.totals.totalPaise - settledPaise
    return { transaction, cancellation: null, settledPaise, remainingPaise, unallocatedPaise: 0, isOverdue: false, status: remainingPaise ? settledPaise ? 'partial' : 'unpaid' : 'paid' }
  }
  await page.route('**/api/transactions/preview', async route => {
    const draft = route.request().postDataJSON()
    previews.push(draft)
    const input = createTransactionSchema.parse({ ...draft, supplyType: draft.supplyType ?? 'intra', number: 'INV/C7/2627/0001', mutationId: deviceId,
      lines: draft.lines.map((line: object) => ({ ratePaise: purchase ? purchaseCatalogueRate : 10000, gstRateBp: 1800, ...line })) })
    if (purchase && control.purchasePriceAfterPreview !== undefined) purchaseCatalogueRate = control.purchasePriceAfterPreview
    const { number: _requestedNumber, mutationId: _mutationId, ...normalized } = input
    const {
      number: _postedNumber,
      createdAt: _createdAt,
      createdByUserId: _createdByUserId,
      deviceId: _deviceId,
      ...candidate
    } = invoice(input)
    await route.fulfill({ json: previewInvoiceResponseSchema.parse({ input: normalized, invoice: candidate,
      party: { id: party.id, version: 1, name: 'Editable audit party', address: null, shipping: party.profile().shipping, balancePaise: 0, creditLimitPaise: null, suggestedDueDate: input.date },
      settings: { version: 0, values: defaultInvoiceSettingsValues(), terms: '', bankAccountId: null, paymentQrBankAccountId: null },
      availability: [], issues: control.blockPreview ? [{ code: 'insufficient_stock', message: 'Stock changed: refresh item selection.' }] : [], warnings: [], canPost: !control.blockPreview, priceSources: input.lines.map(line => ({ lineId: line.id, source: 'regular', pricingVersion: 0 })),
    }) })
  })
  await page.route('**/api/transactions?*', route => {
    const query = new URL(route.request().url()).searchParams
    return route.fulfill({ json: { transactions: [], totalCount: 0, page: Number(query.get('page')), perPage: Number(query.get('perPage')),
      summary: { activeCount: 0, cancelledCount: 0, totalPaise: 0, settledPaise: 0, remainingPaise: 0, overduePaise: 0, cancelledTotalPaise: 0 } } })
  })
  await page.route('**/api/transactions', async route => {
    if (route.request().method() === 'POST') {
      const input = route.request().postDataJSON()
      posts.push(input)
      if (control.rejectPost) { await route.fulfill({ status: 409, json: { error: { code: 'conflict', message: 'Invoice number already used' } } }); return }
      const transaction = invoice(input)
      saved.set(transaction.id, transaction)
      if (failFirst && posts.length === 1) { await route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'Response lost after commit' } } }); return }
      await route.fulfill({ status: 201, json: response(transaction) })
    } else await route.fulfill({ json: { transactions: [], totalCount: 0, page: 1, perPage: 25, summary: { activeCount: 0, cancelledCount: 0, totalPaise: 0, settledPaise: 0, remainingPaise: 0, overduePaise: 0, cancelledTotalPaise: 0 } } })
  })
  await page.route(/\/api\/transactions\/[0-9a-f-]+$/, async route => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)!
    await route.fulfill({ json: response(saved.get(id)!) })
  })
  async function fill() {
    await page.goto(listPath + '/create?partyId=' + party.id)
    await page.getByRole('button', { name: '+ Add Item', exact: true }).click()
    await page.getByRole('button', { name: 'Set quantity for Consultation' }).click()
    await page.getByRole('dialog', { name: 'Quantity: Consultation' }).getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('button', { name: 'Add to Bill [F7]' }).click()
    await page.getByRole('textbox', { name: purchase ? 'Purchase invoice sequence' : 'Invoice sequence', exact: true }).fill('1')
  }
  return { ...party, previews, posts, fill, control, saved, settlements, response, catalog }
}

test('server preview supplies final tax totals; Save reuses the preview and navigates to confirmed details once', async ({ page }) => {
  const state = await fixture(page)
  await state.fill()
  await page.getByRole('tab', { name: 'Preview Mode' }).click()
  await expect(page.getByLabel('Invoice preview').getByText('₹118.00', { exact: true }).first()).toBeVisible()
  await expect.poll(() => state.previews.length).toBe(1)
  await page.getByRole('button', { name: 'Save', exact: true }).click({ clickCount: 3 })
  await expect(page).toHaveURL(/\/view\//)
  expect(state.posts).toHaveLength(1)
  expect(state.previews).toHaveLength(1)
  expect(state.posts[0]!.number).toBe('INV/C7/2627/0001')
  expect(state.posts[0]!.lines[0]!.ratePaise).toBe(10000)
})

test('missing fields and malformed decimals never send preview or posting requests', async ({ page }) => {
  const state = await fixture(page)
  await page.goto(base + '/create')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('sequence')
  await state.fill()
  await page.getByRole('textbox', { name: 'Price per item for Consultation' }).fill('1.234')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('ratePaise')
  expect(state.previews).toHaveLength(0)
  expect(state.posts).toHaveLength(0)
})

test('ambiguous save locks editing and retries exactly the same mutation without another preview', async ({ page }) => {
  const state = await fixture(page, true)
  await state.fill()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('unconfirmed')
  await expect(page.getByRole('textbox', { name: 'Invoice sequence' })).toBeDisabled()
  await page.getByRole('button', { name: 'Retry same save' }).click()
  await expect(page).toHaveURL(/\/view\//)
  expect(state.posts).toHaveLength(2)
  expect(state.posts[1]).toEqual(state.posts[0])
  expect(state.previews).toHaveLength(1)
})

test('refresh after an ambiguous save offers explicit original-request recovery', async ({ page }) => {
  const state = await fixture(page, true)
  await state.fill()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('unconfirmed')
  await page.route('**/api/parties/' + state.id, route => route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'Party no longer available' } } }))
  page.once('dialog', dialog => dialog.accept())
  await page.reload()
  await page.getByRole('button', { name: 'Retry original save' }).click({ clickCount: 3 })
  await expect(page).toHaveURL(/\/view\//)
  expect(state.posts).toHaveLength(2)
  expect(state.posts[1]).toEqual(state.posts[0])
})

test('Save and New starts a fresh invoice identity and preserves the successful draft guard', async ({ page }) => {
  const state = await fixture(page)
  await state.fill()
  await page.getByRole('button', { name: 'Save & New' }).click({ clickCount: 3 })
  await expect(page).toHaveURL(base + '/create')
  await expect(page.getByRole('textbox', { name: 'Invoice sequence' })).toHaveValue('')
  expect(state.posts).toHaveLength(1)
  await state.fill()
  await page.getByRole('textbox', { name: 'Invoice sequence' }).fill('2')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page).toHaveURL(/\/view\//)
  expect(state.posts).toHaveLength(2)
  expect(state.posts[1]!.id).not.toBe(state.posts[0]!.id)
  expect(state.posts[1]!.mutationId).not.toBe(state.posts[0]!.mutationId)
})

test('a later rejected replay cannot erase a previously ambiguous commit', async ({ page }) => {
  const state = await fixture(page, true)
  await state.fill()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('unconfirmed')
  state.control.rejectPost = true
  await page.getByRole('button', { name: 'Retry same save' }).click()
  await expect(page.getByRole('alert')).toContainText('already used')
  await expect(page.getByRole('textbox', { name: 'Invoice sequence' })).toBeDisabled()
  expect(await page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('pos.web.invoice-attempt.v1:')))).toBe(true)
  state.control.rejectPost = false
  await page.getByRole('button', { name: 'Retry same save' }).click()
  await expect(page).toHaveURL(/\/view\//)
  expect(state.posts[2]).toEqual(state.posts[0])
})

test('live list sends debounced search, sort and status to the server; cards use full-match summary', async ({ page }) => {
  await fixture(page)
  await page.clock.install()
  const queries: URLSearchParams[] = []
  await page.route('**/api/transactions?*', async route => {
    const query = new URL(route.request().url()).searchParams
    queries.push(query)
    await route.fulfill({ json: { transactions: [], totalCount: 50, page: Number(query.get('page')), perPage: 25, summary: { activeCount: 50, cancelledCount: 0, totalPaise: 990000, settledPaise: 1000, remainingPaise: 989000, overduePaise: 0, cancelledTotalPaise: 0 } } })
  })
  await page.goto(base)
  await expect(page.getByRole('button', { name: /Total Sales/ })).toContainText('9,900')
  const settings = page.getByRole('button', { name: 'Quick Invoice Settings', exact: true })
  await settings.click()
  const quick = page.getByRole('dialog', { name: 'Quick Settings', exact: true })
  await expect(quick.getByRole('switch', { name: 'Invoice Prefix & Sequence Number' })).toBeVisible()
  await quick.getByRole('tab', { name: 'Party Details' }).click()
  await expect(quick.getByRole('heading', { name: 'Add party custom fields' })).toBeVisible()
  await quick.getByRole('tab', { name: 'Item Table Details' }).click()
  await expect(quick.getByRole('switch', { name: 'Show Purchase Price while adding Items', exact: true })).toBeVisible()
  await expect(quick.getByRole('switch', { name: 'Restrict sales of out-of-stock items', exact: true })).toBeDisabled()
  await expect(quick.getByRole('checkbox', { name: 'Price/Item (₹)', exact: true })).toBeChecked()
  await expect(quick.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await quick.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(settings).toBeFocused()
  await page.getByRole('button', { name: 'Search sales invoices' }).click()
  const search = page.getByRole('textbox', { name: 'Search by invoice number or party name' })
  await search.fill('Example')
  await expect.poll(() => queries.at(-1)?.get('search')).toBe('Example')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect.poll(() => queries.at(-1)?.get('page')).toBe('2')
  const requestsOnSecondPage = queries.length
  await search.fill('Example ')
  await page.clock.runFor(350)
  await expect(page.getByText('Page 2', { exact: true })).toBeVisible()
  expect(queries).toHaveLength(requestsOnSecondPage)
  await page.getByRole('button', { name: 'Amount ↕' }).click()
  await expect.poll(() => queries.at(-1)?.get('sortBy')).toBe('totalPaise')
  expect(queries.at(-1)?.get('page')).toBe('1')
  await page.getByRole('button', { name: /^Unpaid/ }).click()
  await expect.poll(() => queries.at(-1)?.get('status')).toBe('unpaid')
})

test('preview blockers prevent posting and preserve the draft', async ({ page }) => {
  const state = await fixture(page)
  state.control.blockPreview = true
  await state.fill()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert').first()).toContainText('Stock changed')
  expect(state.posts).toHaveLength(0)
  await expect(page.getByRole('textbox', { name: 'Invoice sequence' })).toHaveValue('1')
})

test('a definitive posting rejection unlocks correction and requires a new preview', async ({ page }) => {
  const state = await fixture(page)
  state.control.rejectPost = true
  await state.fill()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('already used')
  await expect(page.getByRole('textbox', { name: 'Invoice sequence' })).toBeEnabled()
  state.control.rejectPost = false
  await page.getByRole('textbox', { name: 'Invoice sequence' }).fill('2')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page).toHaveURL(/\/view\//)
  expect(state.previews).toHaveLength(2)
  expect(state.posts[1]!.number).toBe('INV/C7/2627/0002')
  expect(state.posts[1]!.mutationId).not.toBe(state.posts[0]!.mutationId)
})

test('payment recording validates bounds, posts a single linked allocation and refreshes settlement', async ({ page }) => {
  const state = await fixture(page)
  await state.fill()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page).toHaveURL(/\/view\//)
  const original = state.posts[0]!.id
  const payments: unknown[] = []
  await page.route('**/api/transactions/payments', async route => {
    const input = createTransactionPaymentSchema.parse(route.request().postDataJSON())
    payments.push(input)
    state.settlements.set(original, input.payments[0]!.amountPaise)
    const transaction = postedTransactionSchema.parse({ ...state.saved.get(original)!, id: input.id, kind: 'payment-in', number: input.number, date: input.date, lines: [], payments: input.payments, note: input.note })
    await route.fulfill({ status: 201, json: { ...state.response(transaction), status: 'posted' } })
  })
  await page.getByRole('button', { name: 'Record Payment In' }).click()
  const modal = page.getByRole('dialog', { name: /Record Payment For Invoice/ })
  await modal.getByLabel('Amount Received').fill('119')
  await modal.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(modal.getByRole('alert')).toContainText('within the invoice balance')
  expect(payments).toHaveLength(0)
  await modal.getByLabel('Amount Received').fill('118')
  await modal.getByRole('button', { name: 'Save', exact: true }).click({ clickCount: 3 })
  await expect(modal).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Record Payment In' })).toHaveCount(0)
  expect(payments).toHaveLength(1)
  expect(createTransactionPaymentSchema.parse(payments[0]).allocations).toEqual([{ transactionId: original, amountPaise: 11800 }])
})

for (const width of [1280, 390]) {
test('credit note restores the original editor and saves a partial return at ' + width + 'px', async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 850 })
  const state = await fixture(page)
  await state.fill()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page).toHaveURL(/\/view\//)
  const source = state.saved.get(state.posts[0]!.id)!
  const returns: unknown[] = []
  await page.route('**/api/transactions/returns', async route => {
    const input = createTransactionReturnSchema.parse(route.request().postDataJSON())
    returns.push(input)
    await route.fulfill({ status: 201, json: { ...state.response(postedTransactionSchema.parse({ ...source, id: input.id, kind: 'sales-return', sourceId: source.id, number: input.number })), status: 'posted' } })
  })
  await page.goto('/app/home/vouchers/credit_memo/create?convertible_id=' + source.id)
  await expect(page.getByRole('tab', { name: 'Edit Mode', exact: true })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Preview Mode', exact: true })).toBeVisible()
  await expect(page.getByLabel('Link to Invoice', { exact: true })).toHaveValue(source.number)
  await expect(page.getByRole('columnheader', { name: 'HSN', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Batch No.', exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: 'Credit note sequence' }).fill('2')
  await page.getByRole('textbox', { name: 'Return quantity for Consultation' }).fill('0.5')
  await page.screenshot({ path: testInfo.outputPath('restored-credit-note.png') })
  await page.getByRole('tab', { name: 'Preview Mode', exact: true }).click()
  await expect(page.getByLabel('Invoice preview', { exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Edit Mode', exact: true }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click({ clickCount: 3 })
  await expect(page).toHaveURL(base + '/view/' + source.id)
  expect(returns).toHaveLength(1)
  expect(createTransactionReturnSchema.parse(returns[0]).lines[0]).toMatchObject({ sourceLineId: source.lines[0]!.id, qtyMilli: 500 })
})
}

for (const tracking of ['none', 'batch', 'serial'] as const) {
  test(`${tracking} product selection preserves exact godown, batch and serial allocation in the submitted invoice`, async ({ page }) => {
    const state = await fixture(page)
    const trackingId = '01900000-0000-7000-8000-000000000007'
    const item = { ...state.catalog.items[0]!, type: 'product', stockQtyMilli: 10000,
      tracking: tracking === 'none' ? { mode: 'none' } : tracking === 'batch' ? { mode: 'batch', batches: [] } : { mode: 'serial', serials: [{ id: trackingId, number: 'SN-1', openingGodownId: 'main' }] } }
    await page.route('**/api/inventory/items/search?*', route => route.fulfill({ json: { items: [item], page: 1, perPage: 25, totalCount: 1 } }))
    await page.route('**/api/inventory/balances?*', route => route.fulfill({ json: { itemId, totalQtyMilli: 10000, balances: [{ godownId: 'main', qtyMilli: 10000 }] } }))
    await page.route('**/api/inventory/batches?*', route => route.fulfill({ json: { itemId, itemVersion: 1, batches: [{ id: trackingId, number: 'BATCH-1', totalQtyMilli: 10000, balances: [{ godownId: 'main', qtyMilli: 10000 }] }] } }))
    await page.route('**/api/inventory/serials?*', route => route.fulfill({ json: { itemId, serials: [{ id: trackingId, number: 'SN-1', openingGodownId: 'main', status: 'available', godownId: 'main' }] } }))
    await page.goto(base + '/create?partyId=' + state.id)
    await page.getByRole('button', { name: '+ Add Item', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Set quantity for Consultation' })).toBeVisible()
    let scopeChecks = 0
    page.on('request', request => { if (new URL(request.url()).pathname === '/api/account/me') scopeChecks++ })
    await page.getByRole('button', { name: 'Set quantity for Consultation' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add Item by Godown' })
    await dialog.getByRole('button', { name: '+ Add', exact: true }).click()
    expect(scopeChecks).toBe(1)
    const qty = dialog.getByRole('textbox', { name: /^Quantity in/ })
    if (tracking === 'serial') {
      await qty.fill('0.5')
      await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
      await qty.fill('1')
    } else await qty.fill('1.25')
    await dialog.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('button', { name: 'Add to Bill [F7]' }).click()
    await page.getByRole('textbox', { name: 'Invoice sequence' }).fill('1')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page).toHaveURL(/\/view\//)
    const line = state.posts[0]!.lines[0]!
    if (tracking === 'serial') expect(line.serialSelections).toEqual([{ serialId: trackingId, godownId: 'main' }])
    else expect(line.stockAllocations).toEqual([{ godownId: 'main', batchId: tracking === 'batch' ? trackingId : null, qtyMilli: 1250 }])
  })
}

test('non-owners cannot preview or submit financial invoices', async ({ page }) => {
  const state = await fixture(page)
  await page.route('**/api/account/me', route => route.fulfill({ json: { userId: auditUserId, businessId: auditBusinessId, role: 'staff', deviceId } }))
  await page.goto(base + '/create')
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await page.getByRole('tab', { name: 'Preview Mode' }).click()
  await expect(page.getByRole('alert')).toContainText('owner')
  expect(state.previews).toHaveLength(0)
  expect(state.posts).toHaveLength(0)
})

test('alternative-unit quantity must match selected primary allocations before the preview API is called', async ({ page }) => {
  const state = await fixture(page)
  await page.route('**/api/inventory/items/search?*', route => route.fulfill({ json: { items: [{ ...state.catalog.items[0]!, type: 'product', stockQtyMilli: 10000, alternativeUnit: { unit: 'BOX', primaryQtyMilli: 500 } }], page: 1, perPage: 25, totalCount: 1 } }))
  await page.route('**/api/inventory/balances?*', route => route.fulfill({ json: { itemId, totalQtyMilli: 10000, balances: [{ godownId: 'main', qtyMilli: 10000 }] } }))
  await page.goto(base + '/create?partyId=' + state.id)
  await page.getByRole('button', { name: '+ Add Item', exact: true }).click()
  await page.getByRole('button', { name: 'Set quantity for Consultation' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add Item by Godown' })
  await dialog.getByRole('button', { name: '+ Add', exact: true }).click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'Add to Bill [F7]' }).click()
  await page.getByLabel('Selling unit for Consultation').selectOption('BOX')
  await page.getByLabel('Selling quantity for Consultation').fill('1')
  await page.getByRole('textbox', { name: 'Invoice sequence' }).fill('1')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('stock allocations')
  expect(state.previews).toHaveLength(0)
  await page.getByLabel('Selling quantity for Consultation').fill('2')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page).toHaveURL(/\/view\//)
  expect(state.posts[0]!.lines[0]).toMatchObject({ sellingUnit: 'BOX', qtyMilli: 2000, stockAllocations: [{ godownId: 'main', batchId: null, qtyMilli: 1000 }] })
})

for (const width of [1280, 390]) {
  test(`invoice controls, validation and footer remain reachable at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 850 })
    const state = await fixture(page)
    await state.fill()
    const settings = page.getByRole('button', { name: 'Quick Settings', exact: true })
    await settings.click()
    const quick = page.getByRole('dialog', { name: 'Quick Settings', exact: true })
    await expect(quick.getByRole('switch', { name: 'Invoice Prefix & Sequence Number' })).toBeVisible()
    await quick.getByRole('tab', { name: 'Item Table Details' }).click()
    await expect(quick.getByText('Show or Hide Item Table Columns')).toBeVisible()
    await quick.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(settings).toBeFocused()
    const sequence = await page.getByRole('textbox', { name: 'Invoice sequence' }).boundingBox()
    const invoiceDate = await page.getByLabel('Sales Invoice Date', { exact: true }).boundingBox()
    expect(Math.abs(sequence!.y - invoiceDate!.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(sequence!.height - invoiceDate!.height)).toBeLessThanOrEqual(1)
    await page.screenshot({ path: testInfo.outputPath('invoice-editor.png') })
    const roundOff = page.getByRole('checkbox', { name: 'Auto Round Off', exact: true })
    const manualRoundOff = page.getByRole('textbox', { name: 'Round Off Amount (₹, max 0.99)', exact: true })
    await manualRoundOff.fill('0.25')
    await roundOff.check()
    await expect(manualRoundOff).toHaveCount(0)
    await roundOff.uncheck()
    await expect(manualRoundOff).toHaveValue('0.25')
    await page.getByRole('button', { name: '+ Add / Split Payment', exact: true }).click()
    await expect(page.getByLabel('Amount received', { exact: true })).toBeVisible()
    await expect(page.getByLabel('Payment method', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '+ Add / Split Payment', exact: true }).click()
    await expect(page.getByText('Payment 1', { exact: true })).toBeVisible()
    await expect(page.getByText('Payment 2', { exact: true })).toBeVisible()
    await page.getByLabel('Amount received for payment 1', { exact: true }).fill('100')
    await page.getByRole('button', { name: '+ Add / Split Payment', exact: true }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: '+ Add / Split Payment', exact: true })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('invoice-footer.png') })
  })
}

test('purchase invoices use purchase pricing, the shared round-off layout and a guarded save', async ({ page }, testInfo) => {
  const fixtureData = await fixture(page, false, 'purchase')
  const purchasePath = '/app/home/vouchers/purchase_record'
  await page.setViewportSize({ width: 390, height: 740 })
  await fixtureData.fill()
  await expect(page.getByRole('heading', { name: 'Bill From' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Autofill this bill' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Autofill bill', exact: true })).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Price per item for Consultation' })).toHaveValue('40.00')
  const roundOff = page.getByRole('checkbox', { name: 'Auto Round Off' })
  await expect(roundOff.locator('..')).toHaveCSS('display', 'flex')
  await expect(page.locator('fieldset.voucher-footer')).toHaveCSS('grid-template-columns', /^(none|[\d.]+px)$/)
  await roundOff.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('purchase-round-off-mobile.png') })
  await roundOff.check()
  await expect(page.getByText('Round Off Direction')).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Mark as fully paid' }).check()
  fixtureData.control.purchasePriceAfterPreview = 6000
  await page.getByRole('tab', { name: 'Preview Mode' }).click()
  await expect(page.getByText('BILL FROM', { exact: true })).toBeVisible()
  const save = page.getByRole('button', { name: 'Save', exact: true })
  await save.evaluate(button => { button.click(); button.click(); button.click() })
  await expect(page).toHaveURL(new RegExp(purchasePath + '/view/'))
  expect(fixtureData.posts).toHaveLength(1)
  expect(fixtureData.posts[0]).toMatchObject({
    kind: 'purchase',
    shippingAddressId: null,
    lines: [{ ratePaise: 4000 }],
    roundOff: true,
    payments: [{ amountPaise: 4700, mode: 'cash', bankAccountId: null }],
  })
  const download = page.getByRole('button', { name: 'Download PDF' })
  await expect(download).toBeVisible()
  const downloaded = page.waitForEvent('download')
  await download.click()
  expect((await downloaded).suggestedFilename()).toMatch(/^purchase-invoice-.*\.pdf$/)
  await expect(page.getByRole('button', { name: 'Record Payment Out' })).toHaveCount(0)
  await page.evaluate(() => { window.print = () => undefined })
  await page.getByRole('button', { name: 'Other print options' }).click()
  await page.getByRole('button', { name: 'Print Thermal (80 mm)' }).click()
  await page.emulateMedia({ media: 'print' })
  const printLines = page.locator('.quotation-print-portal[data-print-mode="thermal"] .invoice-document-lines')
  expect(await printLines.evaluate(wrapper => {
    const bounds = wrapper.getBoundingClientRect()
    const amount = wrapper.querySelector('tbody td:nth-child(7)')!.getBoundingClientRect()
    return amount.width > 0 && amount.right <= bounds.right
  })).toBe(true)
  await page.emulateMedia({ media: 'screen' })
  await page.getByRole('button', { name: /Actions for invoice/ }).click()
  await page.getByRole('link', { name: 'Edit History' }).click()
  await expect(page.getByRole('heading', { name: 'Version History' })).toBeVisible()
})

test('purchase line estimates follow price, discount and the resolved preview', async ({ page }) => {
  const state = await fixture(page, false, 'purchase')
  await state.fill()
  await expect(page.getByRole('heading', { name: 'Autofill this bill' })).toHaveCount(0)
  const amount = page.getByRole('textbox', { name: 'Line amount', exact: true })
  await expect(amount).toHaveValue('47.20')
  await page.getByRole('textbox', { name: 'Price per item for Consultation' }).fill('60')
  await page.getByRole('textbox', { name: 'Discount amount for Consultation' }).fill('10')
  await expect(amount).toHaveValue('59.00')
  await page.getByRole('tab', { name: 'Preview Mode' }).click()
  await expect(page.getByLabel('Invoice preview').getByText('₹59.00', { exact: true }).first()).toBeVisible()
  await page.getByRole('tab', { name: 'Edit Mode' }).click()
  await expect(amount).toHaveValue('59.00')
})

test('purchase list filters by status and mobile number and saves a linked payment', async ({ page }, testInfo) => {
  const fixtureData = await fixture(page, false, 'purchase')
  await fixtureData.fill()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Record Payment Out' })).toBeVisible()
  const record = [...fixtureData.saved.values()][0]!
  fixtureData.settlements.set(record.id, 100)
  const partPaid = fixtureData.response(record)
  const requests: string[] = []
  const partyFilters: string[] = []
  const sortDirections: string[] = []
  const mobile = '9000000100'
  await page.route('**/api/parties?*', route => route.fulfill({ json: {
    parties: [partyListEntrySchema.strip().parse({ ...fixtureData.profile(), phone: mobile })],
    totalCount: 1, page: 1, perPage: 100,
  } }))
  await page.route('**/api/transactions?*', route => {
    const request = new URL(route.request().url()).searchParams
    expect(request.get('kind')).toBe('purchase')
    const status = request.get('status')
    if (status) requests.push(status)
    if (request.has('partyId')) partyFilters.push(request.get('partyId')!)
    if (request.has('sortDirection')) sortDirections.push(request.get('sortDirection')!)
    const rows = !status || status === 'partial' ? [partPaid] : []
    return route.fulfill({ json: { transactions: rows, totalCount: rows.length, page: 1,
      perPage: Number(request.get('perPage')), summary: { activeCount: rows.length, cancelledCount: 0,
      totalPaise: rows.length ? record.totals.totalPaise : 0, settledPaise: rows.length ? 100 : 0,
      remainingPaise: rows.length ? partPaid.remainingPaise : 0, overduePaise: 0, cancelledTotalPaise: 0 } } })
  })
  await page.getByRole('link', { name: 'Back to Purchase Invoices' }).click()
  await expect(page.getByRole('heading', { name: 'Purchase Invoices', exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Unpaid/ }).click()
  await expect.poll(() => [...new Set(requests)].sort()).toEqual(['partial', 'unpaid'])
  await expect(page.getByText('Partially Paid', { exact: true })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('purchase-invoices-desktop.png') })
  await page.getByRole('button', { name: 'Search purchase invoices' }).click()
  await page.getByRole('combobox', { name: 'Search mode' }).selectOption('mobile')
  await page.getByRole('textbox', { name: 'Search by mobile number' }).fill(mobile)
  await expect.poll(() => partyFilters.includes(fixtureData.id)).toBe(true)
  await page.getByRole('tab', { name: 'Incomplete Scans' }).click()
  await expect(page.getByRole('button', { name: 'Upload a Bill' })).toBeVisible()
  await page.getByRole('tab', { name: 'All Invoices' }).click()
  await page.getByRole('combobox', { name: 'Invoice date range' }).selectOption('Custom')
  const invoiceDate = record.date
  await page.getByLabel('From date').fill(invoiceDate)
  await page.getByLabel('To date').fill(invoiceDate)
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await page.getByRole('button', { name: 'Date ↕' }).click()
  await expect(page.getByRole('columnheader', { name: 'Date ↕' })).toHaveAttribute('aria-sort', 'ascending')
  await expect.poll(() => sortDirections.includes('asc')).toBe(true)
  await page.getByRole('link', { name: record.number }).click()
  await page.getByRole('link', { name: 'Back to Purchase Invoices' }).click()
  await expect(page.getByRole('button', { name: /^Unpaid/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('textbox', { name: 'Search by mobile number' })).toHaveValue(mobile)
  await expect(page.getByRole('combobox', { name: 'Invoice date range' })).toHaveValue('Custom')
  await expect(page.getByLabel('From date')).toHaveValue(invoiceDate)
  await expect(page.getByLabel('To date')).toHaveValue(invoiceDate)
  await expect(page.getByRole('columnheader', { name: 'Date ↕' })).toHaveAttribute('aria-sort', 'ascending')
  await page.getByRole('link', { name: record.number }).click()
  await page.getByRole('button', { name: 'Record Payment Out' }).click()
  const payment = page.getByRole('dialog', { name: /Record Payment For Invoice/ })
  await expect(payment.getByRole('textbox', { name: 'Amount Paid', exact: true })).toHaveValue('46.20')
  await expect(payment.getByRole('textbox', { name: 'Payment Out Discount' })).toBeDisabled()
  const payments: unknown[] = []
  await page.route('**/api/transactions/payments', async route => {
    const input = createTransactionPaymentSchema.parse(route.request().postDataJSON())
    payments.push(input)
    fixtureData.settlements.set(record.id, record.totals.totalPaise)
    const transaction = postedTransactionSchema.parse({
      ...record, id: input.id, kind: 'payment-out', number: input.number, date: input.date,
      lines: [], payments: input.payments,
    })
    await route.fulfill({ status: 201, json: { ...fixtureData.response(transaction), status: 'posted' } })
  })
  await payment.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(payment).toHaveCount(0)
  expect(payments).toHaveLength(1)
  expect(payments[0]).toMatchObject({ kind: 'payment-out', allocations: [{ transactionId: record.id, amountPaise: partPaid.remainingPaise }] })
})
