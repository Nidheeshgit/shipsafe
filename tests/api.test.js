import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createApp } from '../server/src/app.js'

const rows = []
const store = {
  list: async () => rows,
  async create(data) {
    if (
      rows.some((r) => r.appKey === data.appKey && r.version === data.version)
    ) {
      throw Object.assign(new Error(), { code: 11000 })
    }
    rows.push(data)
    return { _id: 'test' }
  },
}
let online = true,
  server,
  base
before(async () => {
  server = createApp(store, () =>
    online ? 'connected' : 'disconnected',
  ).listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port + '/api/'
})
after(() => server.close())
const sample = {
  application: 'Insight AI',
  version: 'v1.2.0',
  owner: 'QA',
  targetDate: '2026-12-20',
}
const post = (data) =>
  fetch(base + 'releases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })

test('creates and returns a normalized release', async () => {
  assert.equal((await post(sample)).status, 201)
  const result = await (await fetch(base + 'releases')).json()
  assert.equal(result[0].version, '1.2.0')
})
test('reports duplicate versions', async () => {
  const application = 'Reports'
  await post({ ...sample, application })
  assert.equal(
    (await post({ ...sample, application: ' reports ', version: '1.2.0' }))
      .status,
    409,
  )
})
for (const [key, value] of Object.entries({
  owner: ' ',
  application: {},
  version: 'invalid',
  targetDate: '2026-02-30',
})) {
  test('rejects invalid ' + key, async () => {
    assert.equal((await post({ ...sample, [key]: value })).status, 400)
  })
}
test('reports offline database and blocks writes', async () => {
  online = false
  try {
    assert.equal((await fetch(base + 'health')).status, 503)
    assert.equal((await post(sample)).status, 503)
  } finally {
    online = true
  }
})
