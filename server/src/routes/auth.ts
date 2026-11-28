import { randomBytes } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Config } from '../env.js'
import type { Db } from '../db/client.js'
import { SESSION_COOKIE, cookieOptions, createSession, exchangeGithubCode, githubAuthorizeUrl, sessionUser, upsertGithubUser } from '../auth/github.js'

export function registerAuthRoutes(app: FastifyInstance, db: Db, config: Config): void {
  app.get('/api/v1/auth/github', async (_request, reply) => {
    if (!config.githubClientId || !config.githubClientSecret) {
      return reply.code(503).send({ error: 'GitHub OAuth 未配置' })
    }
    const state = randomBytes(16).toString('hex')
    reply.setCookie('ce_oauth_state', state, { httpOnly: true, sameSite: 'lax', secure: config.baseUrl.startsWith('https://'), path: '/', maxAge: 600 })
    return reply.redirect(githubAuthorizeUrl(config, state))
  })

  app.get('/api/v1/auth/github/callback', async (request, reply) => {
    const query = request.query as { code?: string; state?: string }
    if (!query.code || !query.state || query.state !== request.cookies?.ce_oauth_state) {
      return reply.code(400).send({ error: 'OAuth state 校验失败' })
    }
    try {
      const github = await exchangeGithubCode(config, query.code)
      const user = upsertGithubUser(db, github)
      const session = createSession(db, user.id)
      reply.setCookie(SESSION_COOKIE, session.token, cookieOptions(config))
      reply.clearCookie('ce_oauth_state', { path: '/' })
      return reply.redirect('/developers')
    } catch (cause) {
      return reply.code(502).send({ error: cause instanceof Error ? cause.message : 'GitHub 登录失败' })
    }
  })

  app.post('/api/v1/auth/logout', async (request, reply) => {
    const token = request.cookies?.[SESSION_COOKIE]
    if (token) db.run('DELETE FROM sessions WHERE id = ?', [token])
    reply.clearCookie(SESSION_COOKIE, { path: '/' })
    return { ok: true }
  })

  app.get('/api/v1/me', async (request, reply) => {
    const user = sessionUser(db, request)
    if (!user) return reply.code(401).send({ error: '未登录' })
    return { user }
  })

  app.get('/api/v1/users/:id', async (request, reply) => {
    const { id } = request.params as { id: string }
    const user = db.get('SELECT id, login, avatar_url AS avatarUrl FROM users WHERE id = ?', [id])
    return user ?? reply.code(404).send({ error: '用户不存在' })
  })
}
