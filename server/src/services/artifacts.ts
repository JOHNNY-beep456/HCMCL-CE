import AdmZip from 'adm-zip'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateManifest, type PluginManifest, MAX_ARCHIVE_ENTRIES, MAX_PACKAGE_BYTES, MAX_UNCOMPRESSED_BYTES, MAX_ENTRY_BYTES, validRelativePath } from '@hcmcl/plugin-manifest'

export function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

export interface ParsedPackage {
  manifest: PluginManifest
  sha256: string
  size: number
}

/** 校验上传的 .hcmplug：ZIP 安全、manifest 合法、入口存在。 */
export function validatePackage(buffer: Buffer, expected?: { id?: string; version?: string }): ParsedPackage {
  if (buffer.length === 0) throw new Error('插件包为空')
  if (buffer.length > MAX_PACKAGE_BYTES) throw new Error('插件包超过 20 MiB 限制')
  let zip: AdmZip
  try { zip = new AdmZip(buffer) } catch { throw new Error('插件包不是有效 ZIP') }
  const entries = zip.getEntries()
  if (entries.length > MAX_ARCHIVE_ENTRIES) throw new Error('插件包条目超过上限')
  let total = 0
  for (const entry of entries) {
    const name = entry.entryName.replace(/\\/g, '/')
    if (entry.isDirectory) continue
    if (!validRelativePath(name)) throw new Error(`插件包包含不安全路径: ${name}`)
    const size = entry.header.size
    if (size > MAX_ENTRY_BYTES) throw new Error('插件包单文件超过 20 MiB')
    total += size
    if (total > MAX_UNCOMPRESSED_BYTES) throw new Error('插件包解压后超过 64 MiB')
    const attr = entry.header.attr >>> 16
    if ((attr & 0o170000) === 0o120000) throw new Error('插件包包含符号链接')
  }
  const manifestEntry = entries.find((entry) => entry.entryName === 'plugin.json')
  if (!manifestEntry) throw new Error('插件包根目录缺少 plugin.json')
  let raw: unknown
  try { raw = JSON.parse(zip.readAsText(manifestEntry)) } catch { throw new Error('plugin.json 不是有效 JSON') }
  const result = validateManifest(raw)
  if (!result.ok || !result.manifest) throw new Error(result.errors.join('; '))
  const manifest = result.manifest
  if (expected?.id && manifest.id !== expected.id) throw new Error('manifest id 与路由不一致')
  if (expected?.version && manifest.version !== expected.version) throw new Error('manifest version 与路由不一致')
  if (!entries.some((entry) => entry.entryName === manifest.entry.page)) throw new Error('插件入口文件不存在')
  return { manifest, sha256: sha256(buffer), size: buffer.length }
}

/** 内容寻址存储：同一 sha256 只落一份文件。 */
export function storeArtifact(dir: string, buffer: Buffer, digest: string): string {
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `${digest}.hcmplug`)
  writeFileSync(path, buffer, { flag: 'wx' })
  return path
}
