import { once } from 'node:events'
import { createApp } from '../server/src/app.js'
import { demoStore } from '../server/src/stores.js'

// Isolated per process. No environment URI or pre-existing server is used.
export async function startApi() {
  const server = createApp(demoStore(), () => 'connected', true).listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    close: () => server.close(),
  }
}
