// 插件市场页面（内置插件 hcmcl.plugin-market）：只调用固定 CE 市场 API。
import { useEffect, useState } from 'react'
import type { PluginMarketDetail, PluginMarketItem } from '@shared/types'
import { Button, Spinner } from '../../components/ui'
import { usePlugins } from '../provider'
import { PluginConsent } from '../consent'
import type { PluginManifest } from '@hcmcl/plugin-manifest'

export function PluginMarketPage(): JSX.Element {
  const { marketList, marketDetail, installMarket } = usePlugins()
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<PluginMarketItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [detail, setDetail] = useState<PluginMarketDetail | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [consent, setConsent] = useState<{ manifest: PluginManifest; id: string; version: string } | null>(null)

  const load = async (search: string): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const result = await marketList(search)
      setItems(result.plugins ?? [])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      setItems([])
    } finally { setLoading(false) }
  }

  useEffect(() => { void load('') }, [])

  const openDetail = async (id: string): Promise<void> => {
    setBusy(id)
    setError(null)
    try { setDetail(await marketDetail(id)) } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(null) }
  }

  const install = async (item: PluginMarketDetail): Promise<void> => {
    const version = item.latestVersion ?? item.versions[0]?.version
    if (!version) return
    setBusy(item.id)
    setError(null)
    try {
      const installed = await installMarket(item.id, version)
      setConsent({ manifest: installed.manifest, id: installed.id, version })
      setMessage(`已安装 ${installed.manifest.name} ${version}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally { setBusy(null) }
  }

  return (
    <div className="mx-auto flex h-full max-w-5xl flex-col gap-4 overflow-y-auto p-6">
      <header>
        <h1 className="display">插件市场</h1>
        <p className="caption mt-1">浏览、安装与更新社区插件。所有插件都运行在隔离沙箱中，并按权限逐项授权。</p>
      </header>

      <div className="glass-soft flex items-center gap-2 rounded-2xl p-2">
        <input
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-[14px] outline-none"
          placeholder="搜索插件名称、标签或作者"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') void load(query) }}
        />
        <Button icon="search" onClick={() => void load(query)} disabled={loading}>搜索</Button>
      </div>

      {loading && <div className="flex items-center gap-2 py-4 text-[13px]"><Spinner size={15} />正在读取市场…</div>}
      {error && <p className="rounded-xl p-3 text-[13px]" style={{ background: 'rgba(255,69,58,0.14)', color: 'var(--fill-danger)' }}>{error}</p>}
      {message && <p className="glass-soft rounded-xl p-3 text-[13px]">{message}</p>}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {items.map((item) => (
          <article key={item.id} className="glass-soft flex flex-col gap-2 rounded-2xl p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-[15px] font-semibold">{item.name}</h2>
                <p className="caption truncate">{item.id} · {item.version} · {item.license}</p>
              </div>
              <Button size="sm" disabled={busy !== null} onClick={() => void openDetail(item.id)}>详情</Button>
            </div>
            <p className="caption line-clamp-3">{item.summary}</p>
            <div className="mt-auto flex items-center justify-between gap-2">
              <span className="caption">{(item.tags ?? []).join(' · ') || '未标注标签'}</span>
              {detail?.id === item.id
                ? <Button size="sm" variant="primary" disabled={busy !== null} onClick={() => void install(detail)}>安装 {detail.latestVersion ?? ''}</Button>
                : <Button size="sm" disabled={busy !== null} onClick={() => void openDetail(item.id)}>查看版本</Button>}
            </div>
            {detail?.id === item.id && (
              <div className="glass-soft rounded-xl p-3 text-[13px]">
                <p className="mb-1 font-semibold">版本</p>
                <ul className="space-y-1">
                  {detail.versions.slice(0, 5).map((version) => (
                    <li key={version.version} className="flex items-center justify-between gap-2">
                      <span>{version.version}</span>
                      <Button size="sm" disabled={busy !== null} onClick={() => void install({ ...detail, latestVersion: version.version })}>安装</Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        ))}
        {!loading && items.length === 0 && <p className="caption">没有找到插件。</p>}
      </div>

      {consent && (
        <PluginConsent
          manifest={consent.manifest}
          onAccept={() => setConsent(null)}
          onReject={() => setConsent(null)}
        />
      )}
    </div>
  )
}
