import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import AdmZip from 'adm-zip'
import FormData from 'form-data'
import { buildApp, type BuiltApp } from '../src/app.js'
import { loadConfig } from '../src/env.js'
import { createSession } from '../src/auth/github.js'
import type { Db } from '../src/db/client.js'

const manifest = {
  schemaVersion: 1,
  id: 'org.example.fixture',
  name: 'Fixture',
  version: '1.0.0',
  apiVersion: 1,
  description: 'fixture plugin',
  author: { name: 'Fixture' },
  license: 'GPL-3.0-or-later',
  entry: { type: 'web', page: 'dist/index.html' },
  contributes: { pages: [{ id: 'fixture', titleKey: 'page.title', entry: 'dist/index.html' }] },
  permissions: ['storage:own']
}

function packageBuffer(): Buffer {
  const zip = new AdmZip()
  zip.addFile('plugin.json', Buffer.from(JSON.stringify(manifest)))
  zip.addFile('dist/index.html', Buffer.from('<!doctype html><html><body>fixture</body></html>'))
  return zip.toBuffer()
}

function seedUser(db: Db, githubId: number, login: string): { id: string; cookie: string } {
  const id = `user-${githubId}`
  db.run('INSERT INTO users (id, github_id, login, avatar_url, created_at) VALUES (?, ?, ?, ?, ?)', [id, githubId, login, '', Date.now()])
  const session = createSession(db, id)
  return { id, cookie: `ce_session=${session.token}` }
}

describe('HCMCL CE server', () => {
  let dir = ''
  let built: BuiltApp
  let user: { id: string; cookie: string }
  let admin: { id: string; cookie: string }

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'hcmcl-ce-server-'))
    const config = loadConfig({
      CE_BASE_URL: 'http://127.0.0.1:8787',
      CE_DATABASE_URL: ':memory:',
      CE_ARTIFACT_DIR: join(dir, 'artifacts'),
      CE_ADMIN_GITHUB_IDS: '2'
    })
    built = await buildApp(config)
    user = seedUser(built.db, 1, 'developer')
    admin = seedUser(built.db, 2, 'admin')
  })

  afterAll(() => { rmSync(dir, { recursive: true, force: true }) })

  it('exposes health and meta', async () => {
    const health = await built.app.inject({ method: 'GET', url: '/healthz' })
    expect(health.statusCode).toBe(200)
    const meta = await built.app.inject({ method: 'GET', url: '/api/v1/meta' })
    expect(meta.json()).toMatchObject({ market: true, pluginApiVersion: 1 })
  })

  it('requires login for developer routes', async () => {
    const reply = await built.app.inject({ method: 'GET', url: '/api/v1/developer/plugins' })
    expect(reply.statusCode).toBe(401)
  })

  it('uploads, reviews and serves a plugin package', async () => {
    const created = await built.app.inject({
      method: 'POST', url: '/api/v1/developer/plugins', headers: { cookie: user.cookie },
      payload: { id: manifest.id, name: 'Fixture', license: manifest.license, repository: 'https://example.org/fixture', summary: 'fixture' }
    })
    expect(created.statusCode).toBe(201)

    const form = new FormData()
    form.append('file', packageBuffer(), { filename: 'fixture.hcmplug', contentType: 'application/zip' })
    const uploaded = await built.app.inject({
      method: 'POST', url: `/api/v1/developer/plugins/${manifest.id}/versions`,
      headers: { cookie: user.cookie, ...form.getHeaders() }, payload: form.getBuffer()
    })
    expect(uploaded.statusCode).toBe(201)

    const submitted = await built.app.inject({
      method: 'POST', url: `/api/v1/developer/plugins/${manifest.id}/versions/${manifest.version}/submit`,
      headers: { cookie: user.cookie }
    })
    expect(submitted.statusCode).toBe(200)

    const pending = await built.app.inject({ method: 'GET', url: '/api/v1/admin/reviews', headers: { cookie: admin.cookie } })
    expect(pending.json().reviews).toHaveLength(1)
    const versionId = pending.json().reviews[0].id

    const approved = await built.app.inject({
      method: 'POST', url: `/api/v1/admin/reviews/${versionId}`,
      headers: { cookie: admin.cookie }, payload: { decision: 'approve', notes: 'ok' }
    })
    expect(approved.statusCode).toBe(200)

    const list = await built.app.inject({ method: 'GET', url: '/api/v1/market/plugins?query=fixture' })
    expect(list.json().plugins[0]).toMatchObject({ id: manifest.id, version: manifest.version })

    const detail = await built.app.inject({ method: 'GET', url: `/api/v1/market/plugins/${manifest.id}` })
    expect(detail.json().latestVersion).toBe(manifest.version)
    const sha = detail.json().versions[0].sha256

    const download = await built.app.inject({ method: 'GET', url: `/api/v1/market/plugins/${manifest.id}/versions/${manifest.version}/download` })
    expect(download.statusCode).toBe(200)
    expect(download.headers['x-checksum-sha256']).toBe(sha)

    const updates = await built.app.inject({ method: 'GET', url: `/api/v1/market/updates?ids=${manifest.id}@0.9.0` })
    expect(updates.json().updates[0].latest).toBe(manifest.version)
  })

  it('rejects unsafe packages and non-admin review access', async () => {
    const form = new FormData()
    const zip = new AdmZip()
    zip.addFile('plugin.json', Buffer.from(JSON.stringify(manifest)))
    zip.addFile('dist/index.html', Buffer.from('x'))
    form.append('file', zip.toBuffer(), { filename: 'x.hcmplug', contentType: 'application/zip' })
    const forbidden = await built.app.inject({
      method: 'POST', url: `/api/v1/developer/plugins/${manifest.id}/versions`,
      headers: { cookie: user.cookie, ...form.getHeaders() }, payload: form.getBuffer()
    })
    expect(forbidden.statusCode).toBe(409)
    const review = await built.app.inject({ method: 'GET', url: '/api/v1/admin/reviews', headers: { cookie: user.cookie } })
    expect(review.statusCode).toBe(403)
  })
})
