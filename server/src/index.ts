import { loadConfig } from './env.js'
import { buildApp } from './app.js'

const config = loadConfig()
const { app } = await buildApp(config)
await app.listen({ port: config.port, host: '0.0.0.0' })
console.log(`[hcmcl-ce] listening on ${config.baseUrl}`)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app.close().finally(() => process.exit(0))
  })
}
