import express from 'express'
import mongoose from 'mongoose'
import { parseRelease } from './release.js'
import { previewReadiness } from './readiness-route.js'
import { EvidenceError } from './readiness.js'
import { draft, describe, change } from './workflow.js'

export function createApp(store, connected, demo = false) {
  const app = express()
  app.use(express.json({ limit: '10kb' }))
  app.post('/api/readiness/preview', previewReadiness)
  app.get('/api/health', (req, res) => {
    const state = connected()
    res
      .status(state === 'connected' ? 200 : 503)
      .json({ database: state, ...(demo ? { demo: true } : {}) })
  })
  app.use('/api/releases', (req, res, next) => {
    if (connected() !== 'connected')
      return res
        .status(503)
        .json({
          error: 'Database unavailable. Check the API terminal, then refresh.',
        })
    next()
  })
  app.get('/api/releases', async (req, res) =>
    res.json((await store.list()).map(describe)),
  )
  app.post('/api/releases', async (req, res) => {
    const data = parseRelease(req.body)
    if (!data)
      throw new EvidenceError(
        'Enter an application, version like 1.2.0, owner and valid date.',
      )
    const saved = await store.create({ ...data, evidence: draft() })
    res.status(201).json({ id: saved._id })
  })
  app
    .route('/api/releases/:id')
    .all(async (req, res, next) => {
      if (!mongoose.isObjectIdOrHexString(req.params.id))
        throw new EvidenceError('Invalid release ID.')
      const row = await store.find(req.params.id)
      if (!row) return res.status(404).json({ error: 'Release not found.' })
      req.release = row
      if (
        ['DELETE', 'PATCH'].includes(req.method) &&
        req.body?.revision !== (row.revision ?? 0)
      )
        return conflict(res)
      next()
    })
    .get((req, res) => res.json(describe(req.release)))
    .patch(async (req, res) => {
      const { revision, action, data = {} } = req.body
      const updated = await store.update(
        req.params.id,
        revision,
        change(req.release, action, data),
      )
      if (!updated) return conflict(res)
      res.json(describe(updated))
    })
    .delete(async (req, res) => {
      if (req.release.history?.length)
        return res
          .status(409)
          .json({ error: 'A release with saved history cannot be deleted.' })
      if (!(await store.remove(req.params.id, req.body.revision)))
        return conflict(res)
      res.sendStatus(204)
    })

  app.use((err, req, res, next) => {
    if (err.code === 11000)
      return res
        .status(409)
        .json({ error: 'This application version already exists.' })
    if (err.status === 413)
      return res.status(413).json({ error: 'Payload too large.' })
    if (err.type === 'entity.parse.failed')
      return res.status(400).json({ error: 'Malformed JSON.' })
    if (err instanceof EvidenceError)
      return res.status(400).json({ error: err.message })
    if (
      err instanceof mongoose.Error.ValidationError ||
      err instanceof mongoose.Error.CastError
    )
      return res.status(400).json({ error: 'Invalid data.' })
    res.status(500).json({ error: 'Release operation failed.' })
  })
  return app
}
function conflict(res) {
  return res
    .status(409)
    .json({ error: 'The release changed. Close the panel, refresh and retry.' })
}
