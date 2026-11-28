// 安全模式（内核页面）：插件导致启动异常时，零依赖进入并批量禁用外部插件。
import { useState } from 'react'
import { Button } from '../../components/ui'
import { usePlugins } from '../provider'

export function PluginSafeModePage(): JSX.Element {
  const { external, setEnabled, refresh } = usePlugins()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const disableAll = async (): Promise<void> => {
    setBusy(true)
    setMessage(null)
    try {
      for (const plugin of external.filter((item) => item.enabled)) await setEnabled(plugin.id, false)
      await refresh()
      setMessage('已禁用全部外部插件。可返回插件管理器逐个启用排查。')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : String(cause))
    } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col gap-4 overflow-y-auto p-6">
      <header>
        <h1 className="display">安全模式</h1>
        <p className="caption mt-1">当插件导致启动失败或界面异常时，可在这里禁用外部插件并回到内核页面。</p>
      </header>
      {message && <p className="glass-soft rounded-xl p-3 text-[13px]">{message}</p>}
      <div className="glass-soft rounded-2xl p-4">
        <h2 className="title mb-2">已安装外部插件</h2>
        {external.length === 0 ? <p className="caption">没有安装任何外部插件。</p> : (
          <ul className="space-y-2">
            {external.map((plugin) => (
              <li key={plugin.id} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2" style={{ background: 'var(--glass-soft-bg, rgba(255,255,255,0.04))' }}>
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold">{plugin.manifest.name}</span>
                  <span className="caption block truncate">{plugin.id} · {plugin.enabled ? '已启用' : '已禁用'}</span>
                </span>
                <Button size="sm" disabled={busy} onClick={() => void setEnabled(plugin.id, !plugin.enabled)}>
                  {plugin.enabled ? '禁用' : '启用'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex gap-2">
        <Button variant="primary" disabled={busy || external.every((plugin) => !plugin.enabled)} onClick={() => void disableAll()}>
          禁用全部外部插件
        </Button>
        <Button onClick={() => { window.location.hash = '' }}>返回启动器</Button>
      </div>
    </div>
  )
}
