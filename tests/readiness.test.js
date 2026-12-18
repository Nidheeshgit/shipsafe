import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import express from 'express'
import { evaluateRelease, EvidenceError } from '../server/src/readiness.js'
import { previewReadiness } from '../server/src/readiness-route.js'

const example = JSON.parse(
  readFileSync(
    new URL('../docs/readiness-example.json', import.meta.url),
    'utf8',
  ),
)
function clean() {
  const input = structuredClone(example)
  input.bugs = []
  input.checklist.rollbackPlan = true
  return input
}
for (const [passed, total, expected] of [
  [0, 0, 'BLOCKED'],
  [89, 100, 'BLOCKED'],
  [90, 100, 'NEEDS_REVIEW'],
  [94999, 100000, 'NEEDS_REVIEW'],
  [95, 100, 'READY'],
  [100, 100, 'READY'],
]) {
  test(passed + '/' + total + ' gives ' + expected, () => {
    const input = clean()
    input.testResults = { total, passed, failed: total - passed, skipped: 0 }
    const result = evaluateRelease(input)
    assert.equal(result.decision, expected)
    assert.equal(result.testPassRate, total ? (passed * 100) / total : null)
  })
}
test('skipped tests stay in denominator', () => {
  const input = clean()
  input.testResults = { total: 100, passed: 89, failed: 0, skipped: 11 }
  assert.equal(evaluateRelease(input).decision, 'BLOCKED')
})
test('report all blockers and retain warnings', () => {
  const input = structuredClone(example)
  input.bugs.push({ severity: 'high', status: 'in-progress' })
  input.checklist.documentation = false
  const result = evaluateRelease(input)
  assert.equal(result.decision, 'BLOCKED')
  assert.equal(result.blockers.length, 2)
  assert.equal(result.warnings.length, 2)
})
test('reopening changes live decision without mutating prior result', () => {
  const input = clean()
  input.bugs.push({ severity: 'critical', status: 'resolved' })
  const prior = evaluateRelease(input)
  input.bugs[0].status = 'reopened'
  assert.equal(evaluateRelease(input).decision, 'BLOCKED')
  assert.equal(prior.decision, 'READY')
  assert.deepEqual(prior.blockers, [])
})
test('open high severity needs review', () => {
  const input = clean()
  input.bugs.push({ severity: 'high', status: 'open' })
  assert.equal(evaluateRelease(input).decision, 'NEEDS_REVIEW')
})
test('closed critical and open low severity allow readiness', () => {
  const input = clean()
  input.bugs = [
    { severity: 'critical', status: 'closed' },
    { severity: 'low', status: 'open' },
  ]
  assert.equal(evaluateRelease(input).decision, 'READY')
})
for (const key of [
  'codeReview',
  'testing',
  'securityReview',
  'rollbackPlan',
  'databaseVerified',
  'documentation',
  'releaseNotes',
]) {
  test('incomplete check ' + key, () => {
    const input = clean()
    input.checklist[key] = false
    const optional = ['documentation', 'releaseNotes'].includes(key)
    assert.equal(
      evaluateRelease(input).decision,
      optional ? 'NEEDS_REVIEW' : 'BLOCKED',
    )
  })
}
test('no database changes means verification is inapplicable', () => {
  const input = clean()
  input.checklist.databaseChanges = false
  delete input.checklist.databaseVerified
  assert.equal(evaluateRelease(input).decision, 'READY')
})
for (const [label, mutate] of [
  [
    'inconsistent totals',
    (r) => {
      r.testResults.passed = 80
    },
  ],
  [
    'negative counts',
    (r) => {
      r.testResults.skipped = -1
    },
  ],
  [
    'fractional counts',
    (r) => {
      r.testResults.failed = 1.5
    },
  ],
  [
    'missing bugs',
    (r) => {
      delete r.bugs
    },
  ],
  [
    'unknown severity',
    (r) => {
      r.bugs = [{ severity: 'urgent', status: 'open' }]
    },
  ],
  [
    'unknown status',
    (r) => {
      r.bugs = [{ severity: 'critical', status: 'done' }]
    },
  ],
  [
    'missing evidence',
    (r) => {
      delete r.checklist.codeReview
    },
  ],
  [
    'string flag',
    (r) => {
      r.checklist.testing = 'false'
    },
  ],
]) {
  test('reject ' + label, () => {
    const input = clean()
    mutate(input)
    assert.throws(() => evaluateRelease(input), EvidenceError)
  })
}
test('Express preview returns 200 for a valid blocked decision and 400 for invalid evidence', async (t) => {
  const app = express()
  app.use(express.json())
  app.post('/api/readiness/preview', previewReadiness)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  await once(server, 'listening')
  const post = (data) =>
    fetch(
      'http://127.0.0.1:' + server.address().port + '/api/readiness/preview',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      },
    )
  const response = await post(example)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), evaluateRelease(example))
  assert.equal((await post({})).status, 400)
})
