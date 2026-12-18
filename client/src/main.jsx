import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Icon, labels, Drawer, Details, Snapshot, pct } from './components'
import Workspace from './Workspace'
import './style.css'

async function request(path, method = 'GET', data) {
  const res = await fetch('/api/' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (res.status === 204) return
  const result = await res.json().catch(() => null)
  if (!res.ok || !result)
    throw new Error(
      result?.error || 'API unavailable. Check your terminal and refresh.',
    )
  return result
}
function App() {
  const [rows, setRows] = useState([])
  const [filter, setFilter] = useState('ALL')
  const [query, search] = useState('')
  const [panel, open] = useState(null)
  const [history, showHistory] = useState(false)
  const [demo, setDemo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const reset = () => {
    search('')
    setFilter('ALL')
  }
  const close = () => {
    if (!busy) {
      open(null)
      setError('')
    }
  }
  async function run(task) {
    setBusy(true)
    setError('')
    try {
      await task()
      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally {
      setBusy(false)
    }
  }
  function refresh() {
    return run(async () => {
      const health = await request('health')
      setDemo(health.demo)
      setRows(await request('releases'))
      setLoaded(true)
    })
  }
  useEffect(() => {
    // The API and Vite start concurrently. Retry only the initial read.
    let cancelled = false
    async function start() {
      for (let attempt = 0; attempt < 7 && !cancelled; attempt++) {
        if (await refresh()) break
        await new Promise((resolve) => setTimeout(resolve, 1200))
      }
    }
    start()
    return () => {
      cancelled = true
    }
  }, [])
  const current = rows.find((r) => r._id === panel?.id)
  function change(action, data) {
    return run(async () => {
      const path = 'releases/' + current._id
      const updated = await request(
        path,
        action === 'delete' ? 'DELETE' : 'PATCH',
        { revision: current.revision, action, data },
      )
      setRows(
        rows
          .map((r) => (r === current ? updated : r))
          .filter(Boolean)
          .sort((a, b) => a.targetDate.localeCompare(b.targetDate)),
      )
      if (!updated) open(null)
    })
  }
  function create(data) {
    return run(async () => {
      const { id } = await request('releases', 'POST', data)
      const row = await request('releases/' + id)
      setRows(
        [...rows, row].sort((a, b) => a.targetDate.localeCompare(b.targetDate)),
      )
      showHistory(false)
      reset()
      open({ id, start: 'Tests' })
    })
  }
  const entries = history
    ? rows.flatMap((r) => r.history).sort((a, b) => b.at.localeCompare(a.at))
    : rows
  const visible = entries.filter(
    (r) =>
      (filter === 'ALL' || r.readiness?.decision === filter) &&
      [r.application, 'v' + r.version, r.owner]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const critical = rows
    .flatMap((r) => r.evidence.bugs)
    .filter(
      (b) =>
        b.severity === 'critical' && !['closed', 'resolved'].includes(b.status),
    ).length
  const alert = error && <div role="alert">{error}</div>
  return (
    <>
      <header>
        <div className="row shell">
          <strong>
            <Icon name="shield" />
            ShipSafe
          </strong>
          <nav>
            {['Dashboard', 'History'].map((t, i) => (
              <button
                key={t}
                className={history === !!i ? 'chosen' : ''}
                onClick={() => {
                  showHistory(!!i)
                  reset()
                }}
              >
                <Icon name={i ? 'history' : 'ALL'} />
                {t}
              </button>
            ))}
          </nav>
          <small className="end">
            {demo
              ? 'Demo · resets on restart'
              : loaded
                ? 'MongoDB workspace'
                : 'Local workspace'}
          </small>
        </div>
      </header>
      <main className="shell">
        <div className="row wrap">
          <div>
            <h1>{history ? 'Evaluation history' : 'Release overview'}</h1>
            <p>
              {history
                ? 'Review evidence exactly as it was saved.'
                : loaded
                  ? critical +
                    ' open critical ' +
                    (critical === 1 ? 'bug' : 'bugs') +
                    ' across ' +
                    rows.length +
                    ' releases'
                  : 'Connect to your workspace to see readiness.'}
            </p>
          </div>
          <button
            className="end primary"
            disabled={busy || !loaded}
            onClick={() => {
              setError('')
              open({ create: true })
            }}
          >
            <Icon name="plus" />
            New release
          </button>
        </div>
        {!panel && alert}
        {!history && (
          <div className="cards">
            {Object.entries(labels).map(([key, name]) => {
              const n =
                key === 'ALL'
                  ? rows.length
                  : rows.filter((r) => r.readiness.decision === key).length
              return (
                <button
                  key={key}
                  aria-pressed={filter === key}
                  className={key}
                  onClick={() => setFilter(key)}
                >
                  <span className="row">
                    {name}
                    <span className="tile end">
                      <Icon name={key} />
                    </span>
                  </span>
                  <b>{loaded ? n : '—'}</b>
                  <span className="track">
                    <i
                      style={{
                        width:
                          (rows.length ? (n * 100) / rows.length : 0) + '%',
                      }}
                    />
                  </span>
                </button>
              )
            })}
          </div>
        )}
        <section>
          <div className="bar row wrap">
            <h2>{history ? 'Saved evaluations' : 'Release queue'}</h2>
            <input
              className="end"
              aria-label="Search releases"
              type="search"
              placeholder="Search app, version or owner"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <button disabled={busy} onClick={refresh} aria-label="Refresh">
              <Icon name="refresh" />
            </button>
          </div>
          <div className="grid heading">
            <span>Application</span>
            <span>Readiness</span>
            <span>Tests passed</span>
            <span>Blockers</span>
            <span>Owner</span>
            <span>{history ? 'Saved at' : 'Target date'}</span>
          </div>
          {visible.map((r, i) => {
            const result = history ? r : r.readiness
            return (
              <button
                key={r._id || i}
                className="grid record"
                onClick={() => {
                  setError('')
                  open(
                    history
                      ? { snapshot: r }
                      : { id: r._id, start: 'Overview' },
                  )
                }}
              >
                <span className="row">
                  <span
                    className={
                      'tile ' +
                      ['ALL', 'READY', 'NEEDS_REVIEW', 'BLOCKED'][i % 4]
                    }
                  >
                    {r.application[0].toUpperCase()}
                  </span>
                  <span>
                    <b>{r.application}</b>
                    <small>v{r.version}</small>
                  </span>
                </span>
                <span className={'badge ' + result.decision}>
                  {labels[result.decision]}
                </span>
                <span className="row">
                  <span className="track">
                    <i style={{ width: (result.testPassRate || 0) + '%' }} />
                  </span>
                  {pct(result.testPassRate)}
                </span>
                <span>
                  <em>Blockers · </em>
                  {result.blockers.length}
                </span>
                <span>{r.owner}</span>
                <span>
                  {history ? new Date(r.at).toLocaleString() : r.targetDate}
                </span>
              </button>
            )
          })}
          {!visible.length && (
            <p className="empty">
              {busy
                ? 'Loading releases…'
                : !loaded
                  ? 'Start the API and click refresh.'
                  : !entries.length
                    ? history
                      ? 'Save an evaluation from a release overview.'
                      : 'Create a release to start tracking readiness.'
                    : 'No matches. Try a different search or filter.'}
            </p>
          )}
          <footer>
            {visible.length} of {entries.length} shown
          </footer>
        </section>
      </main>
      {panel && (
        <Drawer
          title={
            panel.create
              ? 'New release'
              : panel.snapshot
                ? 'Saved evaluation'
                : 'Live release'
          }
          close={close}
        >
          {alert}
          <fieldset disabled={busy}>
            {panel.create ? (
              <Details save={create} />
            ) : panel.snapshot ? (
              <Snapshot item={panel.snapshot} />
            ) : (
              current && (
                <Workspace
                  r={current}
                  startTab={panel.start}
                  update={change}
                  remove={() => change('delete')}
                />
              )
            )}
          </fieldset>
        </Drawer>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
