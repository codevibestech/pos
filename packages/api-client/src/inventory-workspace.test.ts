import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createItemSchema, MAIN_GODOWN } from '@pos/contracts'
import { createApiClient, createInventoryWorkspaceRequest, runInventoryWorkspaceOperation } from './index.ts'

function client(fetch: typeof globalThis.fetch) {
  return createApiClient({ baseUrl: 'https://example.test', fetch, tokens: {
    getAccessToken: async () => 'test-access',
    getRefreshToken: async () => null,
    saveTokens: async () => {},
    clearTokens: async () => {},
  } })
}

const itemId = '01900000-0000-7000-8000-000000000001'
const main = { id: MAIN_GODOWN, name: 'Main Godown', address: '', version: 1, archived: false }

test('inventory workspace permits member reads and rejects non-owner writes and unknown operations before transport', async () => {
  const paths: string[] = []
  const api = client(async url => {
    paths.push(new URL(String(url)).pathname)
    return Response.json({ godowns: [main] })
  })
  const member = createInventoryWorkspaceRequest((operation, args) => runInventoryWorkspaceOperation(api, false, operation, args))
  assert.deepEqual(await member('listGodowns'), { godowns: [main] })
  await assert.rejects(member('removeItem', itemId), { status: 403 })
  await assert.rejects(runInventoryWorkspaceOperation(api, true, 'toString', []), { status: 400 })
  assert.deepEqual(paths, ['/inventory/godowns'])
})

test('retry after an unconfirmed opening-stock write keeps the item ID and reuses the exact opening request', async () => {
  const input = { id: itemId, name: 'Test product' }
  const stamp = '2026-11-12T00:00:00Z'
  const item = { ...createItemSchema.parse(input), businessId: itemId, createdAt: stamp, updatedAt: stamp,
    deletedAt: null, version: 1, hsn: null, priceIsInclusive: 0, lowStockAtMilli: null }
  const opening = { itemId, godownId: MAIN_GODOWN, date: '2026-11-12', mutationId: itemId, qtyMilli: 1000 }
  const attempts: unknown[] = []
  let creates = 0
  const api = client(async (url, init) => {
    const path = new URL(String(url)).pathname
    if (path === '/inventory/items') return Response.json({ lowStockCount: 0, items: creates ? [{ ...item, stockQtyMilli: 1000, lowStock: false }] : [] })
    if (path === '/items' && init?.method === 'POST') { creates++; return Response.json({ item }) }
    assert.equal(path, '/inventory/opening-stock')
    attempts.push(JSON.parse(String(init?.body)))
    if (attempts.length === 1) throw new Error('Connection closed after posting')
    return Response.json({ movements: [] })
  })
  const owner = createInventoryWorkspaceRequest((operation, args) => runInventoryWorkspaceOperation(api, true, operation, args))
  await assert.rejects(owner('createItem', input, undefined, [opening]), /Opening stock is incomplete or unconfirmed/)
  await owner('createItem', input, undefined, [opening])
  assert.equal(creates, 1)
  assert.deepEqual(attempts, [{ ...opening, note: '' }, { ...opening, note: '' }])
})
