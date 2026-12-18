import React, { useState } from 'react'
import {
  checks,
  Decision,
  Details,
  fields,
  labels,
  Snapshot,
} from './components'

function Tests({ results, send }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const entries = Object.entries(fields(e.currentTarget)).map(
          ([k, v]) => [k, Number(v)],
        )
        send('tests', Object.fromEntries(entries), 'Overview')
      }}
    >
      <p>
        Passed + failed + skipped must equal the total. Skipped tests count
        toward the denominator.
      </p>
      {['total', 'passed', 'failed', 'skipped'].map((k) => (
        <label key={k}>
          {k[0].toUpperCase() + k.slice(1)}
          <input
            name={k}
            type="number"
            required
            min="0"
            max="1000000000"
            defaultValue={results[k]}
          />
        </label>
      ))}
      <button className="primary">Save test results</button>
    </form>
  )
}
function Bugs({ bugs, send }) {
  const [edit, setEdit] = useState(null)
  const bug = edit || {}
  return (
    <>
      <form
        key={bug.id || 'new'}
        onSubmit={async (e) => {
          e.preventDefault()
          const form = e.currentTarget
          if (
            await send(edit ? 'editBug' : 'addBug', {
              ...fields(form),
              id: bug.id,
            })
          ) {
            form.reset()
            setEdit(null)
          }
        }}
      >
        <label>
          Bug title
          <input
            name="title"
            required
            maxLength="120"
            defaultValue={bug.title}
          />
        </label>
        <div className="row">
          <label>
            Severity
            <select name="severity" defaultValue={bug.severity}>
              {['critical', 'high', 'medium', 'low'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select name="status" defaultValue={bug.status}>
              {['open', 'in-progress', 'resolved', 'reopened', 'closed'].map(
                (v) => (
                  <option key={v}>{v}</option>
                ),
              )}
            </select>
          </label>
        </div>
        <label>
          Resolution note (required to resolve or close)
          <input
            name="resolution"
            maxLength="400"
            defaultValue={bug.resolution}
          />
        </label>
        <div className="row">
          <button className="primary">
            {edit ? 'Save bug' : 'Report bug'}
          </button>
          {edit && (
            <button type="button" onClick={() => setEdit(null)}>
              Cancel
            </button>
          )}
        </div>
      </form>
      <h3>Bug log ({bugs.length})</h3>
      {bugs.map((b) => (
        <div className="line" key={b.id}>
          <div>
            <b>{b.title}</b>
            <p>
              {b.severity} · {b.status}
            </p>
            <small>{b.resolution}</small>
          </div>
          <button onClick={() => setEdit(b)}>Edit</button>
          <button
            className="danger"
            onClick={async () => {
              if (
                confirm('Delete this bug from the live release?') &&
                (await send('deleteBug', { id: b.id }))
              )
                setEdit(null)
            }}
          >
            Delete
          </button>
        </div>
      ))}
    </>
  )
}
export default function Workspace({ r, update, remove, startTab }) {
  const [tab, setTab] = useState(startTab)
  const [snapshot, inspect] = useState(null)
  const e = r.evidence
  async function send(action, data, next) {
    const ok = await update(action, data)
    if (ok && next) setTab(next)
    return ok
  }
  if (snapshot)
    return (
      <>
        <button onClick={() => inspect(null)}>Back to history</button>
        <Snapshot item={snapshot} />
      </>
    )
  return (
    <>
      <h2>
        {r.application} v{r.version}
      </h2>
      <p>
        {r.owner} · Target {r.targetDate}
      </p>
      <Decision value={r.readiness} />
      <div className="tabs">
        {['Overview', 'Tests', 'Bugs', 'Checklist', 'History', 'Details'].map(
          (t) => (
            <button
              key={t}
              className={tab === t ? 'active' : ''}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ),
        )}
      </div>
      {tab === 'Overview' && (
        <>
          <h3>Release evidence</h3>
          <button className="wide" onClick={() => setTab('Tests')}>
            {e.testResults.passed} of {e.testResults.total} tests passed
          </button>
          <button className="wide" onClick={() => setTab('Bugs')}>
            Unresolved bugs ·{' '}
            {
              e.bugs.filter((b) => !['closed', 'resolved'].includes(b.status))
                .length
            }
          </button>
          <button className="wide" onClick={() => setTab('Checklist')}>
            Review checklist
          </button>
          <button
            className="wide primary"
            onClick={() => send('evaluate', {}, 'History')}
          >
            Save evaluation
          </button>
          <p>
            Readiness updates with every save. An evaluation keeps a dated copy
            of the evidence and decision.
          </p>
        </>
      )}
      {tab === 'Tests' && <Tests results={e.testResults} send={send} />}
      {tab === 'Bugs' && <Bugs bugs={e.bugs} send={send} />}
      {tab === 'Checklist' && (
        <>
          <p>
            Changes save immediately. Leave database changes unchecked if no
            migration is needed.
          </p>
          {Object.entries(checks).map(([k, label]) =>
            k === 'databaseVerified' && !e.checklist.databaseChanges ? null : (
              <label key={k} className="line">
                <input
                  type="checkbox"
                  checked={e.checklist[k]}
                  onChange={(evt) =>
                    send('checklist', {
                      ...e.checklist,
                      [k]: evt.target.checked,
                    })
                  }
                />
                {label}
              </label>
            ),
          )}
        </>
      )}
      {tab === 'History' &&
        (!r.history.length ? (
          <p>No evaluations saved yet.</p>
        ) : (
          r.history.map((s, i) => (
            <button className="wide" key={i} onClick={() => inspect(s)}>
              <span className={'badge ' + s.decision}>
                {labels[s.decision]}
              </span>
              {new Date(s.at).toLocaleString()}
            </button>
          ))
        ))}
      {tab === 'Details' && (
        <>
          <Details r={r} save={(d) => send('details', d, 'Overview')} />
          <hr />
          {r.history.length ? (
            <p>Releases with saved history are protected from deletion.</p>
          ) : (
            <button
              className="danger"
              onClick={() => {
                if (confirm('Delete this draft and its evidence permanently?'))
                  remove()
              }}
            >
              Delete draft
            </button>
          )}
        </>
      )}
    </>
  )
}
