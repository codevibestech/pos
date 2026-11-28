import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createItemSchema, MAIN_GODOWN } from '@pos/contracts'
import { createApiClient, createBatchedInventoryTransport, createInventoryWorkspaceRequest, runInventoryWorkspaceOperation, createSessionController } from './index.ts'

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

test('inventory batches same-turn reads per scope without caching later identity checks', async () => {
  const api = client(async () => Response.json({ godowns: [main] }))
  const scopes: string[] = []
  const transport = createBatchedInventoryTransport(async (scope, work) => {
    scopes.push(scope.businessId)
    return work(api, { ...scope, role: 'owner', deviceId: null })
  })
  const scope = { userId: itemId, businessId: MAIN_GODOWN }
  const results = await Promise.all([
    transport(scope, 'listGodowns', []), transport(scope, 'listGodowns', []),
    transport({ ...scope, businessId: itemId }, 'listGodowns', []),
  ])
  assert.equal(results.length, 3)
  assert.deepEqual(scopes, [MAIN_GODOWN, itemId])
  await transport(scope, 'listGodowns', [])
  assert.equal(scopes.length, 3)
})

test('a failed batched read does not fail siblings or release the runner before they settle', async () => {
  let finish!: () => void
  const delayed = new Promise<void>(resolve => { finish = resolve })
  let completed = false
  const api = client(async url => {
    if (String(url).endsWith('/categories')) throw new Error('categories offline')
    await delayed
    completed = true
    return Response.json({ godowns: [main] })
  })
  let released = false
  const transport = createBatchedInventoryTransport(async (scope, work) => {
    try { return await work(api, { ...scope, role: 'owner', deviceId: null }) }
    finally { released = true }
  })
  const scope = { userId: itemId, businessId: MAIN_GODOWN }
  const failed = assert.rejects(transport(scope, 'listCategories', []), /categories offline/)
  const successful = transport(scope, 'listGodowns', [])
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(released, false)
  finish()
  await failed
  assert.deepEqual(await successful, { godowns: [main] })
  assert.equal(completed, true)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(released, true)
})

test('queued reads precede writes and each write gets its own live owner check', async () => {
  const events: string[] = []
  const api = client(async () => { events.push('read'); return Response.json({ godowns: [main] }) })
  let tail: Promise<unknown> = Promise.resolve()
  const transport = createBatchedInventoryTransport((scope, work) => {
    const task = tail.then(async () => {
      events.push('check')
      return work(api, { ...scope, role: 'staff', deviceId: null })
    })
    tail = task.catch(() => {})
    return task
  })
  const scope = { userId: itemId, businessId: MAIN_GODOWN }
  const read = transport(scope, 'listGodowns', [])
  const write = assert.rejects(transport(scope, 'removeItem', [itemId]), { status: 403 })
  await Promise.all([read, write])
  assert.deepEqual(events, ['check', 'read', 'check'])
})

test('failed live scope validation rejects the entire batch before any inventory request', async () => {
  let checks = 0
  const controller = createSessionController({
    baseUrl: 'https://example.test',
    read: () => ({ accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600, businessId: MAIN_GODOWN, businesses: [], deviceId: null, counterCode: null }),
    write: () => {}, exclusive: async work => work(),
    fetch: async url => {
      assert.ok(String(url).endsWith('/account/me'))
      checks++
      return Response.json({ userId: itemId, businessId: itemId, role: 'owner', deviceId: null })
    },
  })
  const transport = createBatchedInventoryTransport((scope, work) => controller.withBusiness(scope.userId, scope.businessId, work))
  const scope = { userId: itemId, businessId: MAIN_GODOWN }
  await Promise.all([
    assert.rejects(transport(scope, 'listGodowns', []), { status: 409 }),
    assert.rejects(transport(scope, 'listCategories', []), { status: 409 }),
  ])
  assert.equal(checks, 1)
})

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
