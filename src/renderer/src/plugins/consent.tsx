// 安装/启用外部插件前的权限确认。危险权限默认不勾选，必须逐项确认。
import { useState } from 'react'
import type { PluginManifest } from '@hcmcl/plugin-manifest'
import { Button } from '../components/ui'

const LABELS: Record<string, string> = {
  'accounts:read': '读取账号名称与皮肤（不含令牌）',
  'accounts:write': '添加、删除或切换账号',
  'versions:read': '读取已安装版本列表',
  'versions:install': '下载并安装游戏版本',
  'versions:launch': '启动或停止游戏',
  'instances:manage': '管理实例、模组与存档',
  'resources:search': '搜索资源与整合包',
  'modpack:import': '导入整合包',
  'modpack:export': '导出整合包',
  'files:gameDir': '访问当前游戏目录',
  'files:pick': '打开系统文件选择器',
  'storage:own': '读写本插件私有数据',
  'storage:secret': '使用系统密钥存储保存秘密',
  'ui:toast': '显示宿主提示',
  'ui:openExternal': '打开外部 HTTPS 链接',
  'system:read': '读取平台、内存与启动器版本'
}

const DANGEROUS = new Set([
  'accounts:write', 'versions:install', 'versions:launch', 'instances:manage',
  'modpack:import', 'modpack:export', 'files:gameDir', 'files:pick', 'storage:secret'
])

export function PluginConsent({ manifest, onAccept, onReject }: {
  manifest: PluginManifest
  onAccept: () => void
  onReject: () => void
}): JSX.Element {
  const permissions = manifest.permissions ?? []
  const [accepted, setAccepted] = useState<Set<string>>(new Set())
  const dangerous = permissions.filter((permission) => DANGEROUS.has(permission))
  const ready = dangerous.every((permission) => accepted.has(permission))

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-6" style={{ background: 'var(--scrim)' }}>
      <div className="glass-strong w-full max-w-lg rounded-[24px] p-6">
        <h2 className="title mb-1">插件权限确认</h2>
        <p className="caption mb-4">
          <strong>{manifest.name}</strong>（{manifest.id}）请求以下权限。插件运行在隔离沙箱中，
          只能通过宿主能力桥访问这些能力。
        </p>
        {permissions.length === 0 ? <p className="caption mb-4">此插件未申请任何权限。</p> : (
          <ul className="mb-4 max-h-[40vh] space-y-2 overflow-y-auto pr-1">
            {permissions.map((permission) => {
              const isDangerous = DANGEROUS.has(permission)
              return (
                <li key={permission} className="glass-soft flex items-start gap-3 rounded-xl px-3 py-2">
                  {isDangerous ? (
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-[var(--fill-primary)]"
                      checked={accepted.has(permission)}
                      onChange={() => setAccepted((current) => {
                        const next = new Set(current)
                        if (next.has(permission)) next.delete(permission)
                        else next.add(permission)
                        return next
                      })}
                    />
                  ) : <span className="mt-1 h-4 w-4 shrink-0" />}
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold">{LABELS[permission] ?? permission}</span>
                    <span className="caption block break-all">{permission}{isDangerous ? ' · 高风险，需单独确认' : ''}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={onReject}>禁用插件</Button>
          <Button variant="primary" className="flex-1" disabled={!ready} onClick={onAccept}>信任并启用</Button>
        </div>
      </div>
    </div>
  )
}
