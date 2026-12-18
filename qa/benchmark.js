import { readFile, writeFile } from 'node:fs/promises'
import { startApi } from './api.js'

const sample = JSON.parse(await readFile(new URL('../docs/readiness-example.json', import.meta.url)))
const cases = ['READY', 'NEEDS_REVIEW', 'BLOCKED'].map((expected, i) => ({
  expected,
  body: JSON.stringify({
    ...sample,
    testResults: { total: 100, passed: 96 - i * 3, failed: 4 + i * 3, skipped: 0 },
    bugs: i === 2 ? sample.bugs : [],
    checklist: { ...sample.checklist, rollbackPlan: true },
  }),
}))
const api = await startApi()
const path = '/api/readiness/preview'
const report = { node: process.version, platform: process.platform, path, runs: [] }
async function batch(concurrency, count) {
  let index = 0, errors = 0
  const times = []
  async function worker() {
    while (index < count) {
      const { body, expected } = cases[index++ % cases.length]
      const start = performance.now()
      try {
        const response = await fetch(api.url + path, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body, signal: AbortSignal.timeout(5000),
        })
        const result = await response.json()
        if (response.status !== 200 || result.decision !== expected) errors++
      } catch (error) {
        if (!errors) console.error(error.message)
        errors++
      }
      times.push(performance.now() - start)
    }
  }
  const start = performance.now()
  await Promise.all(Array.from({ length: concurrency }, worker))
  const elapsed = performance.now() - start
  times.sort((a,b) => a-b)
  const percentile = p => Number(times[Math.ceil(count*p)-1].toFixed(2))
  return { concurrency, count, errors, p50Ms: percentile(.5), p95Ms: percentile(.95),
    p99Ms: percentile(.99), requestsPerSecond: Math.round(count * 1000 / elapsed) }
}
try {
  for (const concurrency of [1, 10, 25]) {
    const warmup = await batch(concurrency, 60)
    if (warmup.errors) throw new Error('Invalid warm-up responses')
    const result = await batch(concurrency, 600)
    report.runs.push(result)
    if (result.errors) process.exitCode = 1
  }
  console.table(report.runs)
  await writeFile('benchmark.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  api.close()
}
