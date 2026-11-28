#!/usr/bin/env node
// HCMCL CE 插件 CLI：init / validate / pack。只操作当前目录，不访问网络。
import AdmZip from 'adm-zip'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { validateManifest } from '@hcmcl/plugin-manifest'

const usage = `hcmcl-plugin <command> [dir]

  init <dir>       创建最小插件骨架
  validate [dir]   校验 plugin.json 与入口文件
  pack [dir]       生成 <id>-<version>.hcmplug
`

function fail(message: string): never {
  console.error(`[hcmcl-plugin] ${message}`)
  process.exit(1)
}

function readManifest(dir: string): { raw: unknown; path: string } {
  const path = join(dir, 'plugin.json')
  if (!existsSync(path)) fail(`缺少 ${path}`)
  try { return { raw: JSON.parse(readFileSync(path, 'utf8')), path } } catch { fail('plugin.json 不是有效 JSON') }
}

function validate(dir: string): { id: string; version: string; entry: string } {
  const { raw } = readManifest(dir)
  const result = validateManifest(raw)
  if (!result.ok || !result.manifest) fail(`manifest 无效:\n- ${result.errors.join('\n- ')}`)
  const manifest = result.manifest
  if (!existsSync(join(dir, manifest.entry.page))) fail(`入口文件不存在: ${manifest.entry.page}`)
  console.log(`OK ${manifest.id}@${manifest.version} (apiVersion ${manifest.apiVersion})`)
  return { id: manifest.id, version: manifest.version, entry: manifest.entry.page }
}

function init(dir: string): void {
  const target = resolve(dir)
  if (existsSync(target) && readdirSync(target).length > 0) fail(`目录非空: ${target}`)
  mkdirSync(join(target, 'dist'), { recursive: true })
  const id = `org.example.${basename(target).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'plugin'}`
  writeFileSync(join(target, 'plugin.json'), JSON.stringify({
    schemaVersion: 1,
    id,
    name: basename(target),
    version: '1.0.0',
    apiVersion: 1,
    description: 'HCMCL CE plugin',
    author: { name: 'Your Name' },
    license: 'GPL-3.0-or-later',
    repository: 'https://github.com/you/your-plugin',
    entry: { type: 'web', page: 'dist/index.html' },
    contributes: { pages: [{ id: 'main', titleKey: 'page.title', icon: 'cube', order: 50, entry: 'dist/index.html' }] },
    permissions: ['storage:own'],
    network: { origins: [] }
  }, null, 2))
  writeFileSync(join(target, 'dist', 'index.html'), `<!doctype html>
<html lang="zh-CN">
  <head><meta charset="utf-8"><title>Plugin</title></head>
  <body>
    <h1 id="title">Hello HCMCL CE</h1>
    <script>
      window.hcm.ready()
      const title = document.getElementById('title')
      title.textContent = 'Hello ' + (window.hcm.getState()?.platform ?? 'unknown')
    </script>
  </body>
</html>
`)
  writeFileSync(join(target, 'README.md'), `# ${basename(target)}\n\nHCMCL CE plugin.\n`)
  writeFileSync(join(target, '.gitignore'), 'node_modules\n*.hcmplug\n')
  console.log(`created ${target}`)
}

function walk(root: string, current: string, out: string[]): void {
  for (const name of readdirSync(current)) {
    if (name === 'node_modules' || name === '.git') continue
    const path = join(current, name)
    const stat = statSync(path)
    if (stat.isDirectory()) walk(root, path, out)
    else out.push(relative(root, path).replace(/\\/g, '/'))
  }
}

function pack(dir: string): void {
  const { id, version } = validate(dir)
  const files = ['plugin.json']
  for (const name of ['dist', 'README.md', 'LICENSE']) {
    const path = join(dir, name)
    if (!existsSync(path)) continue
    if (statSync(path).isDirectory()) walk(dir, path, files)
    else files.push(name)
  }
  const zip = new AdmZip()
  for (const file of files) zip.addLocalFile(join(dir, file), file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '', file.includes('/') ? file.slice(file.lastIndexOf('/') + 1) : '')
  const output = join(dir, `${id}-${version}.hcmplug`)
  zip.writeZip(output)
  const size = statSync(output).size
  if (size > 20 * 1024 * 1024) fail(`插件包超过 20 MiB: ${size}`)
  console.log(`packed ${output} (${size} bytes)`)
}

const [command, target = '.'] = process.argv.slice(2)
try {
  if (command === 'init') init(target)
  else if (command === 'validate') validate(target)
  else if (command === 'pack') pack(target)
  else { console.log(usage); process.exit(command ? 1 : 0) }
} catch (cause) {
  fail(cause instanceof Error ? cause.message : String(cause))
}
