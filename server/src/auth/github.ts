import { randomBytes } from 'node:crypto'
import type { FastifyRequest } from 'fastify'
import type { Config } from '../env.js'
import type { Db } from '../db/client.js'

export const SESSION_COOKIE = 'ce_session'
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000

export interface SessionUser {
  id: string
  githubId: number
  login: string
  avatarUrl: string
}

export function createSession(db: Db, userId: string): { token: string; expiresAt: number } {
  const token = randomBytes(32).toString('hex')
  const now = Date.now()
  const expiresAt = now + SESSION_TTL
  db.run('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', [token, userId, expiresAt, now])
  return { token, expiresAt }
}

export function sessionUser(db: Db, request: FastifyRequest): SessionUser | null {
  const token = request.cookies?.[SESSION_COOKIE]
  if (!token) return null
  const row = db.get<{ user_id: string; github_id: number; login: string; avatar_url: string }>(
    'SELECT u.id AS user_id, u.github_id, u.login, u.avatar_url FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?',
    [token, Date.now()]
  )
  return row ? { id: row.user_id, githubId: row.github_id, login: row.login, avatarUrl: row.avatar_url } : null
}

export function isAdmin(config: Config, user: SessionUser | null): boolean {
  return !!user && config.adminGithubIds.has(String(user.githubId))
}

export function githubAuthorizeUrl(config: Config, state: string): string {
  if (!config.githubClientId) throw new Error('GitHub OAuth 未配置')
  const url = new URL('https://github.com/login/oauth/authorize')
  url.searchParams.set('client_id', config.githubClientId)
  url.searchParams.set('redirect_uri', `${config.baseUrl}/api/v1/auth/github/callback`)
  url.searchParams.set('scope', 'read:user')
  url.searchParams.set('state', state)
  return url.toString()
}

interface GithubUser { id: number; login: string; avatar_url: string }

export async function exchangeGithubCode(config: Config, code: string): Promise<GithubUser> {
  if (!config.githubClientId || !config.githubClientSecret) throw new Error('GitHub OAuth 未配置')
  const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: config.githubClientId, client_secret: config.githubClientSecret, code })
  })
  if (!tokenResponse.ok) throw new Error('GitHub OAuth 令牌交换失败')
  const token = await tokenResponse.json() as { access_token?: string; error?: string }
  if (!token.access_token) throw new Error(token.error ?? 'GitHub OAuth 未返回令牌')
  const userResponse = await fetch('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'HCMCL-CE' }
  })
  if (!userResponse.ok) throw new Error('无法读取 GitHub 用户信息')
  return await userResponse.json() as GithubUser
}

export function upsertGithubUser(db: Db, github: GithubUser): SessionUser {
  const existing = db.get<{ id: string }>('SELECT id FROM users WHERE github_id = ?', [github.id])
  if (existing) {
    db.run('UPDATE users SET login = ?, avatar_url = ? WHERE id = ?', [github.login, github.avatar_url, existing.id])
    return { id: existing.id, githubId: github.id, login: github.login, avatarUrl: github.avatar_url }
  }
  const id = randomBytes(16).toString('hex')
  db.run('INSERT INTO users (id, github_id, login, avatar_url, created_at) VALUES (?, ?, ?, ?, ?)', [id, github.id, github.login, github.avatar_url, Date.now()])
  return { id, githubId: github.id, login: github.login, avatarUrl: github.avatar_url }
}

export function cookieOptions(config: Config): { httpOnly: true; sameSite: 'lax'; secure: boolean; path: string; maxAge: number } {
  return { httpOnly: true, sameSite: 'lax', secure: config.baseUrl.startsWith('https://'), path: '/', maxAge: SESSION_TTL / 1000 }
}
