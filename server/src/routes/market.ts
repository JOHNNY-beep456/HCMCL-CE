import { createReadStream, existsSync } from 'node:fs'
import type { FastifyInstance } from 'fastify'
import type { Db } from '../db/client.js'

const PAGE_SIZE = 20

interface PluginRow {
  id: string; name: string; summary: string; license: string; repository: string; tags_json: string
  status: string; owner_id: string
}
interface VersionRow {
  id: string; plugin_id: string; version: string; artifact_path: string; sha256: string
  size: number; status: string; published_at: number | null; downloads: number
}

function publicVersions(db: Db, pluginId: string): VersionRow[] {
  return db.all<VersionRow>(
    "SELECT * FROM plugin_versions WHERE plugin_id = ? AND status = 'approved' ORDER BY published_at DESC",
    [pluginId]
  )
}

function latestOf(db: Db, pluginId: string): VersionRow | undefined {
  return db.get<VersionRow>(
    "SELECT * FROM plugin_versions WHERE plugin_id = ? AND status = 'approved' ORDER BY published_at DESC LIMIT 1",
    [pluginId]
  )
}

function listItem(db: Db, row: PluginRow) {
  const latest = latestOf(db, row.id)
  return {
    id: row.id,
    name: row.name,
    summary: row.summary,
    version: latest?.version ?? '',
    license: row.license,
    tags: JSON.parse(row.tags_json || '[]') as string[],
    downloads: latest?.downloads ?? 0
  }
}

export function registerMarketRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/v1/meta', async () => ({
    name: 'HCMCL CE',
    version: '0.1.0-dev1',
    pluginApiVersion: 1,
    market: true,
    minimumLauncher: '0.1.0'
  }))

  app.get('/api/v1/market/plugins', async (request) => {
    const query = request.query as { query?: string; page?: string }
    const page = Math.max(1, Number(query.page ?? 1) || 1)
    const search = (query.query ?? '').trim().toLowerCase()
    const rows = db.all<PluginRow>("SELECT * FROM plugins WHERE status = 'published'")
    const filtered = search
      ? rows.filter((row) => `${row.id} ${row.name} ${row.summary} ${row.tags_json}`.toLowerCase().includes(search))
      : rows
    const total = filtered.length
    const items = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((row) => listItem(db, row))
    return { plugins: items, page, pageSize: PAGE_SIZE, total }
  })

  app.get('/api/v1/market/plugins/:id', async (request, reply) => {
    const { id } = request.params as { id: string }
    const row = db.get<PluginRow & { description_md: string; homepage: string; owner_id: string }>(
      "SELECT * FROM plugins WHERE id = ? AND status = 'published'", [id]
    )
    if (!row) return reply.code(404).send({ error: '插件不存在或未发布' })
    const owner = db.get<{ login: string; avatarUrl: string }>(
      'SELECT login, avatar_url AS avatarUrl FROM users WHERE id = ?', [row.owner_id]
    )
    const versions = publicVersions(db, id)
    return {
      id: row.id,
      name: row.name,
      summary: row.summary,
      description: row.description_md,
      license: row.license,
      repository: row.repository,
      homepage: row.homepage,
      tags: JSON.parse(row.tags_json || '[]') as string[],
      author: owner ?? null,
      latestVersion: versions[0]?.version ?? '',
      versions: versions.map((version) => ({
        version: version.version,
        sha256: version.sha256,
        size: version.size,
        download: `/api/v1/market/plugins/${row.id}/versions/${version.version}/download`
      }))
    }
  })

  app.get('/api/v1/market/plugins/:id/versions/:version/download', async (request, reply) => {
    const { id, version } = request.params as { id: string; version: string }
    const row = db.get<VersionRow>(
      "SELECT * FROM plugin_versions WHERE plugin_id = ? AND version = ? AND status = 'approved'",
      [id, version]
    )
    if (!row || !existsSync(row.artifact_path)) return reply.code(404).send({ error: '插件版本不存在' })
    db.run('UPDATE plugin_versions SET downloads = downloads + 1 WHERE id = ?', [row.id])
    reply.header('Content-Type', 'application/zip')
    reply.header('Content-Disposition', `attachment; filename="${id}-${version}.hcmplug"`)
    reply.header('X-Checksum-Sha256', row.sha256)
    return reply.send(createReadStream(row.artifact_path))
  })

  app.get('/api/v1/market/updates', async (request) => {
    const ids = String((request.query as { ids?: string }).ids ?? '')
      .split(',').map((item) => item.trim()).filter(Boolean).slice(0, 100)
    const updates: Array<{ id: string; current: string; latest: string; sha256: string; download: string }> = []
    for (const item of ids) {
      const [id, current] = item.split('@')
      if (!id) continue
      const latest = latestOf(db, id)
      if (latest && latest.version !== current) {
        updates.push({ id, current: current ?? '', latest: latest.version, sha256: latest.sha256, download: `/api/v1/market/plugins/${id}/versions/${latest.version}/download` })
      }
    }
    return { updates }
  })
}
