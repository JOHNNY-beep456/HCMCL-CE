import { randomBytes } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Config } from '../env.js'
import type { Db } from '../db/client.js'
import { isAdmin, sessionUser } from '../auth/github.js'

interface ReviewRow {
  id: string; plugin_id: string; version: string; status: string; sha256: string; size: number
  submitted_at: number | null; manifest_json: string; name: string | null; owner: string | null
}

function requireAdmin(db: Db, config: Config, request: Parameters<typeof sessionUser>[1]) {
  const user = sessionUser(db, request)
  if (!user) throw Object.assign(new Error('未登录'), { statusCode: 401 })
  if (!isAdmin(config, user)) throw Object.assign(new Error('需要管理员权限'), { statusCode: 403 })
  return user
}

export function registerAdminRoutes(app: FastifyInstance, db: Db, config: Config): void {
  app.get('/api/v1/admin/reviews', async (request, reply) => {
    try { requireAdmin(db, config, request) } catch (cause) { return reply.code((cause as { statusCode?: number }).statusCode ?? 403).send({ error: (cause as Error).message }) }
    const rows = db.all<ReviewRow>(`
      SELECT v.id, v.plugin_id, v.version, v.status, v.sha256, v.size, v.submitted_at, v.manifest_json,
             p.name, u.login AS owner
      FROM plugin_versions v
      LEFT JOIN plugins p ON p.id = v.plugin_id
      LEFT JOIN users u ON u.id = p.owner_id
      WHERE v.status = 'pending'
      ORDER BY v.submitted_at DESC
    `)
    return { reviews: rows.map((row) => ({ ...row, manifest: JSON.parse(row.manifest_json) })) }
  })

  app.post('/api/v1/admin/reviews/:id', async (request, reply) => {
    let admin
    try { admin = requireAdmin(db, config, request) } catch (cause) { return reply.code((cause as { statusCode?: number }).statusCode ?? 403).send({ error: (cause as Error).message }) }
    const { id } = request.params as { id: string }
    const body = (request.body ?? {}) as { decision?: string; notes?: string }
    const decision = body.decision === 'approve' ? 'approve' : body.decision === 'reject' ? 'reject' : ''
    if (!decision) return reply.code(400).send({ error: 'decision 必须是 approve 或 reject' })
    const version = db.get<{ id: string; plugin_id: string; status: string }>('SELECT id, plugin_id, status FROM plugin_versions WHERE id = ?', [id])
    if (!version) return reply.code(404).send({ error: '版本不存在' })
    if (version.status !== 'pending') return reply.code(409).send({ error: '版本不在待审核状态' })
    const now = Date.now()
    const notes = typeof body.notes === 'string' ? body.notes.slice(0, 4096) : ''
    db.run('INSERT INTO plugin_reviews (id, version_id, reviewer_id, decision, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)', [randomBytes(16).toString('hex'), id, admin.id, decision, notes, now])
    if (decision === 'approve') {
      db.run("UPDATE plugin_versions SET status = 'approved', published_at = ?, review_notes = ? WHERE id = ?", [now, notes, id])
      db.run("UPDATE plugins SET status = 'published', updated_at = ? WHERE id = ?", [now, version.plugin_id])
    } else {
      db.run("UPDATE plugin_versions SET status = 'rejected', review_notes = ? WHERE id = ?", [notes, id])
    }
    db.run('INSERT INTO audit_log (id, actor_id, action, target, detail_json, created_at) VALUES (?, ?, ?, ?, ?, ?)', [randomBytes(16).toString('hex'), admin.id, `review:${decision}`, id, JSON.stringify({ notes }), now])
    return { ok: true, decision }
  })

  app.post('/api/v1/admin/plugins/:id/takedown', async (request, reply) => {
    let admin
    try { admin = requireAdmin(db, config, request) } catch (cause) { return reply.code((cause as { statusCode?: number }).statusCode ?? 403).send({ error: (cause as Error).message }) }
    const { id } = request.params as { id: string }
    const body = (request.body ?? {}) as { reason?: string }
    const plugin = db.get<{ id: string }>('SELECT id FROM plugins WHERE id = ?', [id])
    if (!plugin) return reply.code(404).send({ error: '插件不存在' })
    const now = Date.now()
    db.run("UPDATE plugins SET status = 'suspended', updated_at = ? WHERE id = ?", [now, id])
    db.run('INSERT INTO audit_log (id, actor_id, action, target, detail_json, created_at) VALUES (?, ?, ?, ?, ?, ?)', [randomBytes(16).toString('hex'), admin.id, 'plugin:takedown', id, JSON.stringify({ reason: body.reason ?? '' }), now])
    return { ok: true }
  })
}
