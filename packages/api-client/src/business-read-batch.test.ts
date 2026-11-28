import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createBusinessReadBatch, createApiClient } from './index.ts'

const scope = { userId: '01900000-0000-7000-8000-000000000001', businessId: '01900000-0000-7000-8000-000000000002' }
const api = createApiClient({ baseUrl: 'https://example.test', tokens: {
  getAccessToken: async () => null, getRefreshToken: async () => null,
  saveTokens: async () => {}, clearTokens: async () => {},
} })

test('read batching isolates actors, does not cache checks and executes sibling reads concurrently', async () => {
  const checked: string[] = []
  let active = 0, maximum = 0
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  const batch = createBusinessReadBatch(async (target, work) => {
    checked.push(target.userId)
    return work(api, { ...target, role: 'staff', deviceId: null })
  })
  const work = async () => {
    active++
    maximum = Math.max(maximum, active)
    await gate
    active--
    return 'loaded'
  }
  const reads = [batch.read(scope, work), batch.read(scope, work), batch.read({ ...scope, userId: scope.businessId }, work)]
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(checked, [scope.userId, scope.businessId])
  assert.equal(maximum, 3)
  finish()
  assert.deepEqual(await Promise.all(reads), ['loaded', 'loaded', 'loaded'])
  await batch.read(scope, async () => 'later')
  assert.equal(checked.length, 3)
})

test('a synchronously throwing read does not skip siblings and a rejected live check fails every queued read', async () => {
  const batch = createBusinessReadBatch(async (target, work) => work(api, { ...target, role: 'staff', deviceId: null }))
  let sibling = false
  await Promise.all([
    assert.rejects(batch.read(scope, () => { throw new Error('read failure') }), /read failure/),
    batch.read(scope, async () => { sibling = true }),
  ])
  assert.equal(sibling, true)
  const denied = createBusinessReadBatch(async () => { throw new Error('scope changed') })
  await Promise.all([
    assert.rejects(denied.read(scope, async () => assert.fail('must not execute')), /scope changed/),
    assert.rejects(denied.read(scope, async () => assert.fail('must not execute')), /scope changed/),
  ])
})

test('a fast read reaches its consumer while the shared lock still protects a slow sibling', async () => {
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  let released = false
  const batch = createBusinessReadBatch(async (target, work) => {
    try { return await work(api, { ...target, role: 'staff', deviceId: null }) }
    finally { released = true }
  })
  const slow = batch.read(scope, async () => { await gate; return 'slow' })
  const fast = batch.read(scope, async () => 'fast')
  try {
    assert.equal(await fast, 'fast')
    assert.equal(released, false)
  } finally { finish() }
  assert.equal(await slow, 'slow')
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(released, true)
})
