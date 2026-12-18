import React, { useState, useEffect, useRef } from 'react'
export const labels = {
  ALL: 'All releases',
  READY: 'Ready',
  NEEDS_REVIEW: 'Needs review',
  BLOCKED: 'Blocked',
}
export const checks = {
  codeReview: 'Code review',
  testing: 'Testing',
  securityReview: 'Security review',
  rollbackPlan: 'Rollback plan',
  databaseChanges: 'Includes database changes',
  databaseVerified: 'Database changes verified',
  documentation: 'Documentation (optional)',
  releaseNotes: 'Release notes (optional)',
}
export const pct = (n) =>
  n === null ? 'No tests' : Math.floor((n + 1e-10) * 100) / 100 + '%'
export function Icon({ name }) {
  const paths = {
    ALL: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    READY: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7',
    NEEDS_REVIEW: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
    BLOCKED: 'M8 2h8l6 6v8l-6 6H8l-6-6V8zM12 7v6m0 4v.1',
    history: 'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
    plus: 'M12 4v16M4 12h16',
    shield: 'M12 2L21 5V11Q21 18 12 22Q3 18 3 11V5Z M8 11l3 3 5-6',
    refresh: 'M20 4v6h-6 M20 10a8 8 0 1 0 0 5',
  }
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
export function Decision({ value: v }) {
  return (
    <div className={'notice ' + v.decision}>
      <strong>
        <Icon name={v.decision} />
        {labels[v.decision]} · {pct(v.testPassRate)}
        {v.testPassRate !== null ? ' passed' : ''}
      </strong>
      {v.blockers.map((x) => (
        <div key={x}>Blocker — {x}</div>
      ))}
      {v.warnings.map((x) => (
        <div key={x}>Review — {x}</div>
      ))}
      {v.decision === 'READY' && <div>All release rules passed.</div>}
    </div>
  )
}
export function Drawer({ children, close, title }) {
  const ref = useRef()
  useEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      aria-label={title}
    >
      <div className="row">
        <b>{title}</b>
        <button className="end" onClick={close} aria-label="Close">
          ✕
        </button>
      </div>
      {children}
    </dialog>
  )
}
export const fields = (form) => Object.fromEntries(new FormData(form))
export function Details({ r = {}, save }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save(fields(e.currentTarget))
      }}
    >
      <label>
        Application
        <input
          name="application"
          required
          maxLength="80"
          defaultValue={r.application}
          placeholder="Insight AI"
        />
      </label>
      <label>
        Version
        <input
          name="version"
          required
          maxLength="21"
          defaultValue={r.version}
          placeholder="1.2.0"
        />
      </label>
      <label>
        Owner
        <input name="owner" required maxLength="80" defaultValue={r.owner} />
      </label>
      <label>
        Target date
        <input
          type="date"
          required
          name="targetDate"
          defaultValue={r.targetDate}
        />
      </label>
      <button className="primary">
        {r._id ? 'Save details' : 'Create release'}
      </button>
    </form>
  )
}
export function Snapshot({ item: s }) {
  return (
    <>
      <h2>
        {s.application} v{s.version}
      </h2>
      <p>
        {s.owner} · {new Date(s.at).toLocaleString()} · Policy v
        {s.policyVersion}
      </p>
      <Decision value={s} />
      <h3>Test results</h3>
      {Object.entries(s.evidence.testResults).map(([k, v]) => (
        <div key={k} className="line">
          {k}
          <b>{v}</b>
        </div>
      ))}
      <h3>Bug log</h3>
      {!s.evidence.bugs.length && <p>No bugs reported.</p>}
      {s.evidence.bugs.map((b) => (
        <div className="line" key={b.id}>
          {b.title} · {b.severity} · {b.status} {b.resolution}
        </div>
      ))}
      <h3>Checklist</h3>
      {Object.entries(s.evidence.checklist).map(([k, v]) => (
        <div className="line" key={k}>
          {checks[k]}
          <b>
            {k === 'databaseVerified' && !s.evidence.checklist.databaseChanges
              ? 'N/A'
              : v
                ? 'Yes'
                : 'No'}
          </b>
        </div>
      ))}
    </>
  )
}
