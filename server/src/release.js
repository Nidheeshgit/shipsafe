import mongoose from 'mongoose'

export function parseRelease(body) {
  const { application, version, owner, targetDate } = body ?? {}
  if (
    ![application, version, owner, targetDate].every(
      (field) =>
        typeof field === 'string' && field.trim() && field.length <= 80,
    )
  )
    return null
  if (!/^v?\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version)) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return null
  const date = new Date(targetDate)
  if (
    !Number.isFinite(date.valueOf()) ||
    date.toISOString().slice(0, 10) !== targetDate
  )
    return null
  return {
    application: application.trim(),
    appKey: application.trim().toLowerCase(),
    owner: owner.trim(),
    version: version.replace(/^v/, ''),
    targetDate,
  }
}

const schema = new mongoose.Schema(
  {
    application: { type: String, required: true },
    appKey: { type: String, required: true, select: false },
    owner: { type: String, required: true },
    version: { type: String, required: true },
    evidence: mongoose.Schema.Types.Mixed,
    history: { type: [mongoose.Schema.Types.Mixed], default: [] },
    revision: { type: Number, default: 0 },
    targetDate: { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
)

schema.index({ appKey: 1, version: 1 }, { unique: true })
export const Release = mongoose.model('Release', schema)
