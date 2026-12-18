import { evaluateRelease, EvidenceError } from './readiness.js'

// Stateless preview. Persisted decisions must use evidence loaded from MongoDB.
export function previewReadiness(req, res, next) {
  try {
    return res.json(evaluateRelease(req.body))
  } catch (err) {
    if (err instanceof EvidenceError)
      return res.status(400).json({ error: err.message })
    return next(err)
  }
}
