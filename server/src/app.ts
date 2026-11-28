import { existsSync } from 'node:fs'
import { join } from 'node:path'
import Fastify, { type FastifyInstance } from 'fastify'
import cookie from '@fastify/cookie'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import { MAX_PACKAGE_BYTES } from '@hcmcl/plugin-manifest'
import type { Config } from './env.js'
import { createDatabase, type Db } from './db/client.js'
import { registerAuthRoutes } from './routes/auth.js'
import { registerMarketRoutes } from './routes/market.js'
import { registerDeveloperRoutes } from './routes/developer.js'
import { registerAdminRoutes } from './routes/admin.js'

export interface BuiltApp { app: FastifyInstance; db: Db }

export async function buildApp(config: Config, options: { db?: Db; webRoot?: string } = {}): Promise<BuiltApp> {
  const db = options.db ?? createDatabase(config.databaseUrl)
  const app = Fastify({ logger: false, bodyLimit: 512 * 1024, trustProxy: true })
  await app.register(cookie, { secret: config.sessionSecret })
  await app.register(multipart, {
    limits: { fileSize: MAX_PACKAGE_BYTES, files: 1, fields: 32 }
  })

  app.get('/healthz', async () => ({ ok: true, service: 'hcmcl-ce-server', version: '0.1.0-dev1' }))
  registerAuthRoutes(app, db, config)
  registerMarketRoutes(app, db)
  registerDeveloperRoutes(app, db, config)
  registerAdminRoutes(app, db, config)

  const webRoot = options.webRoot ?? join(process.cwd(), 'web', 'dist')
  if (existsSync(webRoot)) {
    await app.register(fastifyStatic, { root: webRoot, prefix: '/', wildcard: true })
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) return reply.code(404).send({ error: '接口不存在' })
      return reply.sendFile('index.html')
    })
  }

  app.setErrorHandler((error, _request, reply) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500
    if (status >= 500) console.error('[hcmcl-ce]', error)
    reply.code(status).send({ error: status >= 500 ? '服务器内部错误' : (error as { message?: string }).message ?? '请求失败' })
  })

  return { app, db }
}
