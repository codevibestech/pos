import { expect, test } from '@playwright/test'
import { transactionResponseSchema } from '@pos/contracts'
import { mockEditableParty, auditBusinessId, auditUserId } from './api-request-fixture'

const list = '/app/home/parties'
const date = '2026-11-01'
const transactionId = '01900000-0000-7000-8000-000000000005'
const categoryId = '01900000-0000-7000-8000-000000000006'
const invoiceNumber = 'INV/C1/2627/0042'
const buckets = {
  undated: 0, upcoming: 0, 'due-today': 0, 'overdue-1-15': 25000, 'overdue-16-30': 0, 'overdue-31-plus': 0,
}

test('party activity filters reach the scoped API and the ledger preserves its signed balances', async ({ page }) => {
  const { id } = await mockEditableParty(page)
  const invoice = transactionResponseSchema.parse({
    transaction: {
      id: transactionId, version: 1, businessId: auditBusinessId, createdByUserId: auditUserId, deviceId: null, kind: 'sale',
      number: invoiceNumber, date, dueDate: date, partyId: id, partyNameSnapshot: 'Editable audit party',
      partyGstinSnapshot: null, partyAddressSnapshot: null, supplyType: 'intra', sourceId: null,
      note: '', lines: [], payments: [], createdAt: date + 'T00:00:00Z',
      totals: { taxablePaise: 25000, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, cessPaise: 0, subTotalPaise: 25000, roundOffPaise: 0, totalPaise: 25000 },
      balanceEffectPaise: 25000,
    },
    cancellation: null, settledPaise: 0, remainingPaise: 25000, unallocatedPaise: 0, isOverdue: true, status: 'unpaid',
  })
  const requests: URLSearchParams[] = []
  await page.route('**/api/transactions?*', async route => {
    const query = new URL(route.request().url()).searchParams
    requests.push(query)
    const next = query.get('page') === '2'
    await route.fulfill({ json: {
      transactions: [next ? { ...invoice, transaction: { ...invoice.transaction, number: 'INV page 2' } } : invoice],
      totalCount: 2, page: next ? 2 : 1, perPage: 1,
      summary: { activeCount: 2, cancelledCount: 0, totalPaise: 50000, settledPaise: 0, remainingPaise: 50000, overduePaise: 50000, cancelledTotalPaise: 0 },
    } })
  })
  let ledgerFails = true
  await page.route(`**/api/parties/${id}/ledger?*`, async route => {
    if (ledgerFails) {
      await route.fulfill({ status: 403, json: { error: { code: 'forbidden', message: 'Try again' } } })
      return
    }
    await route.fulfill({ json: {
      partyId: id, startDate: date, endDate: date, openingBalancePaise: 25000, closingBalancePaise: -5000,
      entries: [{ id: transactionId, date, kind: 'payment-in', referenceId: null, note: null, amountPaise: -30000, runningBalancePaise: -5000 }],
      totalCount: 1, page: 1, perPage: 25,
    } })
  })
  await page.goto(list + '/' + id)
  await expect(page.getByRole('heading', { name: 'Editable audit party' })).toBeVisible()
  expect(requests).toHaveLength(0)
  await page.getByRole('tab', { name: 'Transactions', exact: true }).click()
  await expect(page.getByRole('link', { name: invoiceNumber })).toHaveAttribute('href', /sales_invoice\/view\//)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByRole('link', { name: 'INV page 2' })).toBeVisible()
  await page.getByLabel('Transaction type').selectOption('sale')
  await expect(page.getByRole('link', { name: invoiceNumber })).toBeVisible()
  await page.getByLabel('Transaction status').selectOption('overdue')
  await page.getByLabel('Date range').selectOption('All Dates')
  await page.getByRole('button', { name: 'Amount', exact: true }).click()
  await expect.poll(() => Object.fromEntries(requests.at(-1) ?? [])).toMatchObject({
    partyId: id, kind: 'sale', overdue: 'true', page: '1', sortBy: 'totalPaise', sortDirection: 'asc',
  })
  expect(requests.at(-1)?.has('startDate')).toBe(false)
  await page.getByRole('tab', { name: 'Ledger (Statement)' }).click()
  await expect(page.getByRole('alert')).toHaveText('Could not load party ledger.')
  ledgerFails = false
  await page.getByRole('button', { name: 'Try again' }).click()
  const ledger = page.getByRole('row', { name: /Payment In/ })
  await expect(ledger).toContainText('₹300.00')
  await expect(ledger).toContainText('-₹50.00')
  await expect(page.getByText('Closing balance', { exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Item Wise Report' }).click()
  await expect(page.getByText('Financial data is not connected to this view yet.')).toBeVisible()
})

test('Parties report menu uses posted invoice reports and renders global ageing buckets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 650 })
  const { id } = await mockEditableParty(page)
  const seen: URLSearchParams[] = []
  const summary = { invoiceCount: 4, partyCount: 2, totalOutstandingPaise: 30000, overduePaise: 25000, unallocatedPaymentPaise: 100, buckets }
  const partyName = 'Editable audit party'
  await page.route('**/api/parties/categories?*', route => route.fulfill({ json: {
    definitions: [{ id: categoryId, businessId: auditBusinessId, kind: 'category', name: 'Retail',
      version: 1, archivedAt: null, partyCount: 1, createdAt: date + 'T00:00:00Z', updatedAt: date + 'T00:00:00Z' }],
    totalCount: 1, page: 1, perPage: 100,
  } }))
  for (const report of ['outstanding', 'ageing']) {
    await page.route(`**/api/reports/${report}?*`, async route => {
      const query = new URL(route.request().url()).searchParams
      seen.push(query)
      await route.fulfill({ json: {
        scope: 'posted-invoices', direction: query.get('direction'), asOfDate: query.get('asOfDate'),
        page: 1, perPage: 25, totalCount: 1, summary,
        ...(report === 'outstanding'
          ? { invoices: [{ transactionId, partyId: id, partyName, number: invoiceNumber, date, dueDate: date,
            daysPastDue: 4, totalPaise: 25000, initialPaidPaise: 0, returnedPaise: 0, allocatedPaise: 0, outstandingPaise: 25000 }] }
          : { parties: [{ partyId: id, partyName, invoiceCount: 1, totalOutstandingPaise: 25000, buckets }] }),
      } })
    })
  }
  await page.goto(list + '?balanceDirection=collect')
  await page.getByRole('button', { name: 'Reports', exact: true }).click()
  await page.getByRole('button', { name: 'Partywise Outstanding', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Party Wise Outstanding' })).toBeVisible()
  await expect(page.getByRole('link', { name: invoiceNumber })).toBeVisible()
  await expect(page.getByLabel('Totals across all matching pages')).toContainText('₹300.00')
  await page.getByRole('button', { name: 'To Pay', exact: true }).click()
  await page.getByLabel('As of date').fill(date)
  await page.getByLabel('Filter report by category').selectOption(categoryId)
  await page.getByRole('combobox', { name: 'Select Party' }).click()
  await page.getByRole('option', { name: partyName }).click()
  await expect.poll(() => Object.fromEntries(seen.at(-1) ?? [])).toMatchObject({
    direction: 'payable', asOfDate: date, categoryId, partyId: id,
  })
  await page.getByRole('link', { name: 'Back to parties', exact: true }).click()
  await expect(page).toHaveURL(/balanceDirection=collect/)
  await page.getByRole('button', { name: 'Reports', exact: true }).click()
  await page.getByRole('button', { name: 'Receivable Ageing Report', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Ageing Report' })).toBeVisible()
  await expect(page.getByRole('row', { name: /Total across pages/ })).toContainText('₹300.00')
  await expect(page.getByRole('columnheader', { name: '31+ days' })).toBeVisible()
})
