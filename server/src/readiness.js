// Policy v1. Store this version alongside saved decisions when adding history.
const required = {
  codeReview: 'code review',
  testing: 'testing',
  securityReview: 'security review',
  rollbackPlan: 'the rollback plan',
}
const optional = {
  documentation: 'documentation',
  releaseNotes: 'release notes',
}
const severities = ['critical', 'high', 'medium', 'low']
const statuses = ['open', 'in-progress', 'reopened', 'resolved', 'closed']

export class EvidenceError extends Error {}

function requireObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new EvidenceError(label + ' must be an object.')
  }
}

function validate(evidence) {
  requireObject(evidence, 'Evidence')
  const { testResults, bugs, checklist } = evidence
  requireObject(testResults, 'testResults')
  const { total, passed, failed, skipped } = testResults
  for (const n of [total, passed, failed, skipped]) {
    if (!Number.isSafeInteger(n) || n < 0 || n > 1_000_000_000) {
      throw new EvidenceError(
        'Test counts must be integers from 0 to 1 billion.',
      )
    }
  }
  if (passed + failed + skipped !== total) {
    throw new EvidenceError('Passed + failed + skipped must equal total.')
  }

  if (!Array.isArray(bugs))
    throw new EvidenceError('Provide a bugs array. Use [] for no bugs.')
  for (const bug of bugs) {
    requireObject(bug, 'Bug')
    if (!severities.includes(bug.severity) || !statuses.includes(bug.status)) {
      throw new EvidenceError('Unknown bug severity or status.')
    }
  }

  requireObject(checklist, 'checklist')
  for (const key of [
    ...Object.keys(required),
    ...Object.keys(optional),
    'databaseChanges',
  ]) {
    if (typeof checklist[key] !== 'boolean')
      throw new EvidenceError(key + ' must be true or false.')
  }
  if (
    checklist.databaseChanges &&
    typeof checklist.databaseVerified !== 'boolean'
  ) {
    throw new EvidenceError(
      'Provide databaseVerified when databaseChanges is true.',
    )
  }
}

export function evaluateRelease(evidence) {
  validate(evidence)
  const {
    testResults: { total, passed },
    checklist,
    bugs,
  } = evidence
  const blockers = []
  const warnings = []

  // Compare whole counts before formatting the percentage. Skips stay in total.
  if (total === 0) blockers.push('Record test results.')
  else if (passed * 100 < total * 90)
    blockers.push('Test pass rate is below 90%.')
  else if (passed * 100 < total * 95)
    warnings.push('Review the test pass rate below 95%.')

  const unresolved = bugs.filter(
    (b) => !['resolved', 'closed'].includes(b.status),
  )
  const count = (severity) =>
    unresolved.filter((b) => b.severity === severity).length
  const critical = count('critical')
  const high = count('high')
  if (critical) blockers.push('Unresolved critical bugs: ' + critical)
  if (high) warnings.push('Unresolved high-severity bugs: ' + high)

  for (const [key, label] of Object.entries(required)) {
    if (!checklist[key]) blockers.push('Complete ' + label + '.')
  }
  if (checklist.databaseChanges && !checklist.databaseVerified) {
    blockers.push('Verify database changes.')
  }
  for (const [key, label] of Object.entries(optional)) {
    if (!checklist[key]) warnings.push('Complete ' + label + '.')
  }

  return {
    policyVersion: 1,
    decision: blockers.length
      ? 'BLOCKED'
      : warnings.length
        ? 'NEEDS_REVIEW'
        : 'READY',
    testPassRate: total ? (passed * 100) / total : null,
    blockers,
    warnings,
  }
}
