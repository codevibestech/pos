import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QueryClient, QueryObserver, focusManager } from '@tanstack/react-query'
import { financialInvalidationKeys, retryWorkspaceRead, workspaceReadPolicy } from './readPolicy.ts'
import { inventoryInvalidationKeys } from './inventory/invalidation.ts'

test('stale workspace reads ignore tab focus while mutation invalidation still fetches', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  client.mount()
  let calls = 0
  const queryKey = ['inventory', 'actor', 'business', 'catalog']
  const observer = new QueryObserver(client, {
    ...workspaceReadPolicy, staleTime: 0, queryKey,
    queryFn: async () => ++calls,
  })
  const stop = observer.subscribe(() => {})
  try {
    await observer.refetch()
    const before = calls
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(calls, before)
    await client.invalidateQueries({ queryKey })
    assert.equal(calls, before + 1)
  } finally {
    stop()
    observer.destroy()
    client.unmount()
    client.clear()
    focusManager.setFocused(undefined)
  }
})

test('read retries stop on client errors and bound transient failures', () => {
  for (const status of [400, 401, 403, 404, 409, 429]) assert.equal(retryWorkspaceRead(0, { status }), false)
  assert.equal(retryWorkspaceRead(0, { status: 503 }), true)
  assert.equal(retryWorkspaceRead(1, { status: 503 }), false)
  assert.equal(retryWorkspaceRead(0, new Error('offline')), true)
  assert.equal(retryWorkspaceRead(1, new Error('offline')), false)
})

test('inventory and financial invalidation leave unrelated resources and other tenants fresh', async () => {
  const client = new QueryClient()
  const keys = [
    ['inventory', 'actor', 'business', 'catalog'],
    ['inventory', 'actor', 'business', 'categories'],
    ['inventory', 'actor', 'business', 'godowns'],
    ['inventory', 'actor', 'other-business', 'catalog'],
    ['business-profile', 'actor', 'business'],
    ['invoice-items', 'actor:business'],
    ['sales-invoices', 'actor', 'business'],
  ]
  try {
    for (const key of keys) client.setQueryData(key, { fixture: true })
    for (const queryKey of inventoryInvalidationKeys('actor', 'business', 'items')) await client.invalidateQueries({ queryKey })
    assert.equal(client.getQueryState(keys[0]!)?.isInvalidated, true)
    assert.equal(client.getQueryState(keys[5]!)?.isInvalidated, true)
    for (const index of [1, 2, 3, 4, 6]) assert.equal(client.getQueryState(keys[index]!)?.isInvalidated, false)
    for (const queryKey of financialInvalidationKeys('actor', 'business')) await client.invalidateQueries({ queryKey })
    assert.equal(client.getQueryState(keys[6]!)?.isInvalidated, true)
    for (const index of [1, 2, 3, 4]) assert.equal(client.getQueryState(keys[index]!)?.isInvalidated, false)
  } finally { client.clear() }
})


test('financial changes refresh party rows, summary and reports only in the same scope', async () => {
  const client=new QueryClient();
  const keys=[
    ['parties','actor:business','list',{page:2}],
    ['parties','actor:business','summary','today'],
    ['parties','actor:business','financials','ledger','party'],
    ['parties','actor:business','financials','outstanding',{page:2}],
    ['parties','actor:other','financials','outstanding',{page:2}],
  ];
  try {
    keys.forEach(key=>client.setQueryData(key,{}));
    for(const queryKey of financialInvalidationKeys('actor','business')) await client.invalidateQueries({queryKey});
    assert.equal(client.getQueryState(keys[0]!)?.isInvalidated,true);
    assert.equal(client.getQueryState(keys[1]!)?.isInvalidated,true);
    assert.equal(client.getQueryState(keys[2]!)?.isInvalidated,true);
    assert.equal(client.getQueryState(keys[3]!)?.isInvalidated,true);
    assert.equal(client.getQueryState(keys[4]!)?.isInvalidated,false);
  } finally {client.clear();}
});
