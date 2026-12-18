import mongoose from 'mongoose'
import { createApp } from './app.js'
import { Release } from './release.js'
import { mongoStore, demoStore } from './stores.js'

const demo = process.argv.includes('--demo')
let initialized = false,
  initFailed = false,
  shuttingDown = false
function getConnectionState() {
  if (shuttingDown) return 'disconnected'
  if (demo) return 'connected'
  if (initFailed) return 'initialization-failed'
  if (!initialized || mongoose.connection.readyState === 2) return 'connecting'
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
}
function logError(label, error) {
  console.error(label, {
    name: error?.name,
    code: error?.code,
    syscall: error?.syscall,
    cause: error?.cause?.code,
  })
}
const app = createApp(demo ? demoStore() : mongoStore, getConnectionState, demo)
const server = app.listen(5000, '127.0.0.1', () =>
  console.log('API at http://127.0.0.1:5000/api/health'),
)
async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  const timeout = setTimeout(() => process.exit(1), 12000)
  timeout.unref()
  await new Promise((resolve) => server.close(resolve))
  try {
    await mongoose.connection.close()
  } catch (err) {
    logError('MongoDB close failed', err)
    process.exitCode = 1
  }
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, shutdown)
for (const event of ['connected', 'reconnected', 'disconnected'])
  mongoose.connection.on(event, () => console.log('MongoDB', event))
mongoose.connection.on('error', (e) => logError('MongoDB connection error', e))
if (demo) console.log('Demo mode. Data resets when the server stops.')
else if (!process.env.MONGODB_URI) {
  initFailed = true
  console.warn('Set MONGODB_URI in server/.env and restart.')
} else {
  try {
    await mongoose.connect(process.env.MONGODB_URI, {
      dbName: 'frigga_db',
      serverSelectionTimeoutMS: 8000,
    })
    await Release.init()
    initialized = true
    console.log('MongoDB connected. Release index ready.')
  } catch (e) {
    initFailed = true
    logError('MongoDB initialization failed', e)
  }
}
