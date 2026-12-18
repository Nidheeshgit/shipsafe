import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import mongoose from 'mongoose'
import { createApp } from '../server/src/app.js'
import { memoryStore, mongoStore } from '../server/src/stores.js'
import { Release } from '../server/src/release.js'
import { draft } from '../server/src/workflow.js'

const input = {
  application: 'Checkout',
  version: '1.0.0',
  targetDate: '2026-12-20',
  owner: 'QA',
}
const evidence = draft()
evidence.testResults = { total: 100, passed: 95, failed: 5, skipped: 0 }
for (const k of Object.keys(evidence.checklist)) evidence.checklist[k] = true

async function setup(t, state = 'connected', store = memoryStore()) {
  const server = createApp(store, () => state).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return async function request(method, path, body, expected) {
    const response = await fetch(
      'http://127.0.0.1:' + server.address().port + '/api/' + path,
      {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      },
    )
    const result = response.status === 204 ? null : await response.json()
    assert.equal(response.status, expected, JSON.stringify(result))
    return result
  }
}
for (const state of [
  'connected',
  'connecting',
  'disconnected',
  'initialization-failed',
]) {
  test('health ' + state, async (t) => {
    const call = await setup(t, state)
    assert.deepEqual(
      await call('GET', 'health', undefined, state === 'connected' ? 200 : 503),
      { database: state },
    )
  })
  if (state !== 'connected')
    test('cannot write while ' + state, async (t) => {
      const call = await setup(t, state)
      await call('POST', 'releases', input, 503)
    })
}
for (const [title, body, expected, state] of [
  ['ready', evidence, 'READY'],
  ['no results', draft(), 'BLOCKED'],
  ['invalid', {}, null],
  ['offline preview', evidence, 'READY', 'disconnected'],
]) {
  test(title, async (t) => {
    const call = await setup(t, state)
    const result = await call(
      'POST',
      'readiness/preview',
      body,
      expected ? 200 : 400,
    )
    if (expected) assert.equal(result.decision, expected)
  })
}
for (const [title, body, status] of [
  ['missing owner', { ...input, owner: undefined }, 400],
  ['invalid JSON', '{"bad":', 400],
  ['oversized body', { ...input, owner: 'a'.repeat(11000) }, 413],
]) {
  test(title, async (t) => {
    const call = await setup(t)
    await call('POST', 'releases', body, status)
  })
}
for (const field of ['application', 'version'])
  test('allow different ' + field, async (t) => {
    const call = await setup(t)
    await call('POST', 'releases', input, 201)
    await call(
      'POST',
      'releases',
      { ...input, [field]: field === 'application' ? 'Search' : '1.0.1' },
      201,
    )
  })

async function lifecycle(t, store) {
  const call = await setup(t, 'connected', store)
  const { id } = await call('POST', 'releases', input, 201)
  await call(
    'POST',
    'releases',
    { ...input, application: ' CHECKOUT ', version: 'v1.0.0' },
    409,
  )
  const url = 'releases/' + id
  const read = () => call('GET', url, undefined, 200)
  let r = await read()
  const change = async (action, data = {}, status = 200) => {
    const result = await call(
      'PATCH',
      url,
      { action, data, revision: r.revision },
      status,
    )
    if (status === 200) r = result
  }
  assert.equal(r.readiness.decision, 'BLOCKED')
  await change('tests', evidence.testResults)
  await change('checklist', evidence.checklist)
  assert.equal(r.readiness.decision, 'READY')
  await change('evaluate', { decision: 'BLOCKED' })
  await change('addBug', {
    title: 'CSV corrupt',
    severity: 'critical',
    status: 'open',
  })
  assert.equal(r.readiness.decision, 'BLOCKED')
  await change('evaluate')
  const bug = r.evidence.bugs[0]
  await change('editBug', { ...bug, status: 'resolved' }, 400)
  await change('editBug', {
    ...bug,
    status: 'resolved',
    resolution: 'Export tested',
  })
  assert.equal(r.readiness.decision, 'READY')
  await change('editBug', { ...bug, status: 'reopened' })
  await change('deleteBug', { id: bug.id })
  await change('details', { ...input, version: '1.0.2' })
  const saved = await read()
  assert.deepEqual(
    saved.history.map((x) => x.decision),
    ['BLOCKED', 'READY'],
  )
  assert.equal(saved.history[0].evidence.bugs[0].status, 'open')
  assert.equal(saved.history[0].version, '1.0.0')
  await call('PATCH', url, { revision: 0, action: 'evaluate' }, 409)
  await call('DELETE', url, { revision: r.revision }, 409)
  const draftId = (
    await call('POST', 'releases', { ...input, version: '2.0.0' }, 201)
  ).id
  await call('DELETE', 'releases/' + draftId, { revision: 0 }, 204)
  await call('GET', 'releases/' + draftId, undefined, 404)
}
test('complete release lifecycle', (t) => lifecycle(t, memoryStore()))
test(
  'local MongoDB lifecycle',
  { skip: !process.env.SHIPSAFE_TEST_PORT },
  async (t) => {
    const port = Number(process.env.SHIPSAFE_TEST_PORT)
    assert(Number.isInteger(port) && port > 0 && port <= 65535)
    const dbName = 'shipsafe_test_' + Date.now()
    await mongoose.connect('mongodb://127.0.0.1:' + port, {
      dbName,
      serverSelectionTimeoutMS: 3000,
    })
    t.after(async () => {
      try {
        if (mongoose.connection.name === dbName)
          await mongoose.connection.dropDatabase()
      } finally {
        await mongoose.disconnect()
      }
    })
    await Release.init()
    await lifecycle(t, mongoStore)
  },
)
