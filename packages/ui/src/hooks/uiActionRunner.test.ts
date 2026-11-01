import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createUIActionRunner } from './uiActionRunner.ts'

test('a pending platform save rejects duplicate submissions and accepts a later retry', async () => {
  const pending: boolean[] = []
  const run = createUIActionRunner((value) => pending.push(value), (error) => assert.fail(String(error)))
  let release!: () => void
  let calls = 0
  const saving = run(() => new Promise<void>((resolve) => { calls++; release = resolve }))
  assert.deepEqual(pending, [true])
  assert.equal(await run(() => { calls++ }), false)
  assert.equal(calls, 1)
  release()
  assert.equal(await saving, true)
  assert.equal(await run(() => { calls++ }), true)
  assert.equal(calls, 2)
  assert.deepEqual(pending, [true, false, true, false])
})

test('false and rejected saves keep the draft unaccepted; failures do not lock future actions', async () => {
  const errors: unknown[] = []
  const pending: boolean[] = []
  const run = createUIActionRunner((value) => pending.push(value), (error) => errors.push(error))
  const failure = new Error('Desktop storage unavailable')
  assert.equal(await run(() => false), false)
  assert.equal(await run(async () => { throw failure }), false)
  assert.deepEqual(errors, [failure])
  assert.equal(await run(async () => true), true)
  assert.deepEqual(pending, [true, false, true, false, true, false])
})

test('separate consumers execute their own callbacks without sharing a pending lock', async () => {
  const web = createUIActionRunner(() => {}, (error) => assert.fail(String(error)))
  const desktop = createUIActionRunner(() => {}, (error) => assert.fail(String(error)))
  const effects: string[] = []
  let release!: () => void
  const waiting = web(() => new Promise<void>((resolve) => { release = resolve; effects.push('web HTTP') }))
  assert.equal(await desktop(() => { effects.push('desktop IPC') }), true)
  release()
  assert.equal(await waiting, true)
  assert.deepEqual(effects, ['web HTTP', 'desktop IPC'])
})
