import { randomUUID } from 'node:crypto'
import { evaluateRelease, EvidenceError } from './readiness.js'
import { parseRelease } from './release.js'

export function draft() {
  return {
    testResults: { total: 0, passed: 0, failed: 0, skipped: 0 },
    bugs: [],
    checklist: {
      codeReview: false,
      testing: false,
      securityReview: false,
      rollbackPlan: false,
      databaseChanges: true,
      databaseVerified: false,
      documentation: false,
      releaseNotes: false,
    },
  }
}

export function describe(row) {
  const {
    _id,
    application,
    version,
    owner,
    targetDate,
    revision = 0,
    history = [],
    evidence = draft(),
  } = row
  return {
    _id,
    application,
    version,
    owner,
    targetDate,
    revision,
    history,
    evidence,
    readiness: evaluateRelease(evidence),
  }
}

function check(condition, message) {
  if (!condition) throw new EvidenceError(message)
}
function bugFields(input) {
  const { title, status, severity, resolution = '' } = input
  check(
    typeof title === 'string' && title.trim() && title.length <= 120,
    'Provide a bug title up to 120 characters.',
  )
  check(
    typeof resolution === 'string' && resolution.length <= 400,
    'Limit the resolution to 400 characters.',
  )
  check(
    !['resolved', 'closed'].includes(status) || resolution.trim(),
    'Add a resolution note before resolving.',
  )
  return {
    title: title.trim(),
    status,
    severity,
    resolution: resolution.trim(),
  }
}

// This function only receives the stored release and an allowlisted action payload.
export function change(row, action, input) {
  const r = describe(row)
  const e = structuredClone(r.evidence)
  check(
    input && typeof input === 'object' && !Array.isArray(input),
    'An object is required.',
  )
  switch (action) {
    case 'details': {
      const meta = parseRelease(input)
      check(meta, 'Invalid application, owner, date or version.')
      return meta
    }
    case 'tests':
      e.testResults = Object.fromEntries(
        Object.keys(draft().testResults).map((k) => [k, input[k]]),
      )
      break
    case 'checklist':
      e.checklist = Object.fromEntries(
        Object.keys(draft().checklist).map((k) => [k, input[k]]),
      )
      if (e.checklist.databaseChanges === false)
        e.checklist.databaseVerified = false
      break
    case 'addBug':
      check(e.bugs.length < 100, 'Maximum 100 bugs per release.')
      e.bugs.push({ ...bugFields(input), id: randomUUID() })
      break
    case 'editBug':
    case 'deleteBug': {
      const i = e.bugs.findIndex((b) => b.id === input.id)
      check(i >= 0, 'Unknown bug.')
      if (action === 'editBug')
        e.bugs[i] = { ...bugFields(input), id: input.id }
      else e.bugs.splice(i, 1)
      break
    }
    case 'evaluate': {
      check(r.history.length < 100, 'Maximum 100 evaluations per release.')
      const snapshot = {
        at: new Date().toISOString(),
        application: r.application,
        version: r.version,
        owner: r.owner,
        targetDate: r.targetDate,
        evidence: e,
        ...r.readiness,
      }
      const history = [snapshot, ...r.history]
      check(
        Buffer.byteLength(JSON.stringify(history)) < 10_000_000,
        'History size limit reached.',
      )
      return { history }
    }
    default:
      throw new EvidenceError('Unknown operation.')
  }
  evaluateRelease(e)
  return { evidence: e }
}
