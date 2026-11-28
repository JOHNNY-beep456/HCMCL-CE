import { randomBytes } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { validPluginId } from '@hcmcl/plugin-manifest'
import type { Config } from '../env.js'
import type { Db } from '../db/client.js'
import { sessionUser } from '../auth/github.js'
import { storeArtifact, validatePackage } from '../services/artifacts.js'

interface PluginRow { id: string; owner_id: string; status: string }
interface VersionRow { id: string; version: string; status: string; sha256: string; size: number; review_notes: string; submitted_at: number | null }

function requireUser(db: Db, request: Parameters<typeof sessionUser>[1]) {
  const user = sessionUser(db, request)
  if (!user) throw Object.assign(new Error('未登录'), { statusCode: 401 })
  return user
}

function https(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text && !/^https:\/\//.test(text)) throw Object.assign(new Error('链接必须是 https'), { statusCode: 400 })
  return text
}

export function registerDeveloperRoutes(app: FastifyInstance, db: Db, config: Config): void {
  app.post('/api/v1/developer/plugins', async (request, reply) => {
    const user = requireUser(db, request)
    const body = (request.body ?? {}) as Record<string, unknown>
    const id = typeof body.id === 'string' ? body.id : ''
    if (!validPluginId(id)) return reply.code(400).send({ error: '插件 id 必须是反域名格式' })
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 128) : ''
    if (!name) return reply.code(400).send({ error: '插件名称必填' })
    const license = typeof body.license === 'string' ? body.license.trim().slice(0, 128) : ''
    if (!license) return reply.code(400).send({ error: '许可证必填' })
    const repository = https(body.repository)
    const summary = typeof body.summary === 'string' ? body.summary.slice(0, 512) : ''
    const description = typeof body.description === 'string' ? body.description.slice(0, 64 * 1024) : ''
    const tags = Array.isArray(body.tags) ? body.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 12).map((tag) => tag.slice(0, 32)) : []
    const now = Date.now()
    const existing = db.get<PluginRow>('SELECT * FROM plugins WHERE id = ?', [id])
    if (existing) {
      if (existing.owner_id !== user.id) return reply.code(403).send({ error: '插件已属于其他开发者' })
      db.run('UPDATE plugins SET name = ?, summary = ?, description_md = ?, license = ?, repository = ?, tags_json = ?, updated_at = ? WHERE id = ?', [name, summary, description, license, repository, JSON.stringify(tags), now, id])
    } else {
      db.run("INSERT INTO plugins (id, owner_id, name, summary, description_md, license, repository, tags_json, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)", [id, user.id, name, summary, description, license, repository, JSON.stringify(tags), now, now])
    }
    const plugin = db.get('SELECT * FROM plugins WHERE id = ?', [id])
    return reply.code(existing ? 200 : 201).send({ plugin })
  })

  app.get('/api/v1/developer/plugins', async (request) => {
    const user = requireUser(db, request)
    const rows = db.all<Record<string, unknown>>('SELECT * FROM plugins WHERE owner_id = ?', [user.id])
    return {
      plugins: rows.map((plugin) => ({
        ...plugin,
        tags: JSON.parse(String(plugin.tags_json ?? '[]')),
        versions: db.all<VersionRow>('SELECT * FROM plugin_versions WHERE plugin_id = ? ORDER BY submitted_at DESC', [plugin.id])
          .map((version) => ({ id: version.id, version: version.version, status: version.status, sha256: version.sha256, size: version.size, reviewNotes: version.review_notes, submittedAt: version.submitted_at }))
      }))
    }
  })

  app.post('/api/v1/developer/plugins/:id/versions', async (request, reply) => {
    const user = requireUser(db, request)
    const { id } = request.params as { id: string }
    const plugin = db.get<PluginRow>('SELECT * FROM plugins WHERE id = ? AND owner_id = ?', [id, user.id])
    if (!plugin) return reply.code(404).send({ error: '插件不存在或无权上传' })
    if (plugin.status === 'suspended') return reply.code(403).send({ error: '插件已下架' })
    const part = await request.file()
    if (!part) return reply.code(400).send({ error: '缺少插件包文件' })
    const buffer = await part.toBuffer()
    let parsed
    try { parsed = validatePackage(buffer, { id }) } catch (cause) {
      return reply.code(400).send({ error: cause instanceof Error ? cause.message : '插件包校验失败' })
    }
    const exists = db.get<VersionRow>('SELECT * FROM plugin_versions WHERE plugin_id = ? AND version = ?', [id, parsed.manifest.version])
    if (exists) return reply.code(409).send({ error: '该版本已上传' })
    const artifactPath = storeArtifact(config.artifactDir, buffer, parsed.sha256)
    const now = Date.now()
    const versionId = randomBytes(16).toString('hex')
    db.run('INSERT INTO plugin_versions (id, plugin_id, version, manifest_json, artifact_path, sha256, size, status, submitted_at, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)', [versionId, id, parsed.manifest.version, JSON.stringify(parsed.manifest), artifactPath, parsed.sha256, parsed.size, 'draft'])
    db.run('UPDATE plugins SET updated_at = ? WHERE id = ?', [now, id])
    return reply.code(201).send({ version: { id: versionId, version: parsed.manifest.version, sha256: parsed.sha256, size: parsed.size, status: 'draft' } })
  })

  app.post('/api/v1/developer/plugins/:id/versions/:version/submit', async (request, reply) => {
    const user = requireUser(db, request)
    const { id, version } = request.params as { id: string; version: string }
    const plugin = db.get<PluginRow>('SELECT * FROM plugins WHERE id = ? AND owner_id = ?', [id, user.id])
    if (!plugin) return reply.code(404).send({ error: '插件不存在或无权提交' })
    const row = db.get<VersionRow>('SELECT * FROM plugin_versions WHERE plugin_id = ? AND version = ?', [id, version])
    if (!row) return reply.code(404).send({ error: '版本不存在' })
    if (!['draft', 'rejected'].includes(row.status)) return reply.code(409).send({ error: '当前版本状态不可提交' })
    db.run("UPDATE plugin_versions SET status = 'pending', submitted_at = ?, review_notes = '' WHERE id = ?", [Date.now(), row.id])
    return { ok: true, status: 'pending' }
  })

  app.get('/api/v1/developer/plugins/:id/versions', async (request, reply) => {
    const user = requireUser(db, request)
    const { id } = request.params as { id: string }
    const plugin = db.get<PluginRow>('SELECT * FROM plugins WHERE id = ? AND owner_id = ?', [id, user.id])
    if (!plugin) return reply.code(404).send({ error: '插件不存在或无权查看' })
    return { versions: db.all<VersionRow>('SELECT * FROM plugin_versions WHERE plugin_id = ?', [id]) }
  })
}
