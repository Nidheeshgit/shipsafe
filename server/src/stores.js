import mongoose from 'mongoose'
import { Release } from './release.js'
import { parseRelease } from './release.js'
import { draft, change } from './workflow.js'

// Older records have no revision field. Their first update upgrades them to revision 1.
const filter = (_id, revision) =>
  revision === 0
    ? { _id, $or: [{ revision: 0 }, { revision: { $exists: false } }] }
    : { _id, revision }

export const mongoStore = {
  list: () => Release.find().sort({ targetDate: 1 }).lean(),
  find: (id) => Release.findById(id).lean(),
  create: (data) => Release.create(data),
  update: (id, revision, patch) =>
    Release.findOneAndUpdate(
      filter(id, revision),
      { $set: patch, $inc: { revision: 1 } },
      { returnDocument: 'after', runValidators: true },
    ).lean(),
  remove: (id, revision) =>
    Release.findOneAndDelete(filter(id, revision)).lean(),
}

export function memoryStore() {
  const rows = new Map()
  function save(r) {
    for (const other of rows.values()) {
      if (
        other._id !== r._id &&
        other.appKey === r.appKey &&
        other.version === r.version
      )
        throw Object.assign(new Error('duplicate'), { code: 11000 })
    }
    rows.set(r._id, r)
    return r
  }
  return {
    list: () =>
      [...rows.values()].sort((a, b) =>
        a.targetDate.localeCompare(b.targetDate),
      ),
    find: (id) => rows.get(id),
    create: (data) =>
      save({
        ...data,
        _id: new mongoose.Types.ObjectId().toString(),
        revision: 0,
      }),
    update(id, revision, patch) {
      const old = rows.get(id)
      if (old?.revision === revision)
        return save({ ...old, ...patch, revision: revision + 1 })
    },
    remove(id, revision) {
      return rows.get(id)?.revision === revision && rows.delete(id)
    },
  }
}

export function demoStore() {
  const store = memoryStore()
  const examples = [
    ['Checkout API', '2.4.0', 'Anya Rao', 96, 'critical'],
    ['Insight AI', '1.2.0', 'Nidheesh', 98],
    ['Identity Hub', '3.1.2', 'Dev Shah', 93],
    ['Cloud Sync', '1.8.1', 'Mira Roy', 100],
    ['Billing Core', '4.0.0', 'Anya Rao', 87],
    ['Search API', '2.0.1', 'Dev Shah', 97, 'high'],
    ['Reports', '1.6.0', 'Mira Roy', 95],
  ]
  examples.forEach(([application, version, owner, passed, severity], i) => {
    const targetDate = new Date(Date.now() + (i + 1) * 86400000)
      .toISOString()
      .slice(0, 10)
    const e = draft()
    e.testResults = { total: 100, passed, failed: 100 - passed, skipped: 0 }
    for (const k in e.checklist) e.checklist[k] = true
    if (i === 0) e.checklist.rollbackPlan = false
    const r = store.create({
      ...parseRelease({ application, version, owner, targetDate }),
      evidence: e,
    })
    if (severity)
      Object.assign(
        r,
        change(r, 'addBug', {
          title: i
            ? 'Search results go stale'
            : 'Payment retries duplicate orders',
          status: 'open',
          severity,
        }),
      )
    Object.assign(r, change(r, 'evaluate', {}))
  })
  return store
}
