// 市场插件沙箱容器。插件运行在无 same-origin 的 iframe 中，
// 通过 window.hcm 与宿主 postMessage 通信；宿主逐项检查 manifest 权限。
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PluginManifest } from '@hcmcl/plugin-manifest'
import { useApp } from '../store'
import { dispatchCapability, canCall } from './capabilities'
import type { PluginPageContext } from './types'
import { usePlugins } from './provider'

const MAX_MESSAGE = 1024 * 1024
const RATE_WINDOW_MS = 1000
const RATE_LIMIT = 32

export function PluginFrame({ pluginId, manifest, entry, context }: {
  pluginId: string
  manifest: PluginManifest
  entry: string
  context: PluginPageContext
}): JSX.Element {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const { effectiveTheme, locale, selectedAccount } = useApp()
  const { pages } = usePlugins()
  const [toast, setToast] = useState<string | null>(null)
  const windowStart = useRef(Date.now())
  const callsInWindow = useRef(0)
  const pageIds = useRef(new Set(pages.map((page) => page.id)))
  const contextRef = useRef(context)
  contextRef.current = context

  useEffect(() => { pageIds.current = new Set(pages.map((page) => page.id)) }, [pages])

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    let alive = true

    const send = (message: unknown): void => {
      try { frame.contentWindow?.postMessage(message, '*') } catch { /* 卸载后的迟到投递 */ }
    }

    const initState = async (): Promise<Record<string, unknown>> => {
      const state: Record<string, unknown> = {
        pluginId,
        pluginVersion: manifest.version,
        locale,
        theme: effectiveTheme,
        launcherVersion: await window.api.getVersion(),
        platform: window.api.platform,
        settings: {},
        account: null,
        selectedVersion: null,
        installed: []
      }
      if (canCall(manifest, 'accounts.list')) {
        try {
          const accounts = await window.api.accounts.list()
          const selected = accounts.find((account) => account.id === selectedAccount?.id) ?? accounts[0]
          if (selected) state.account = { id: selected.id, name: selected.name, skinUrl: selected.skinUrl }
        } catch { /* 权限拒绝时保持 null */ }
      }
      if (canCall(manifest, 'versions.list')) {
        try {
          const versions = await window.api.installed.listAll()
          state.installed = versions.map((version) => ({ id: version.id, name: version.id, loader: version.loader ?? null, loaderVersion: null }))
        } catch { /* 只读失败不阻断插件 */ }
      }
      return state
    }

    const onMessage = (event: MessageEvent): void => {
      if (!alive || event.source !== frame.contentWindow) return
      const data = event.data as { source?: string; type?: string; payload?: Record<string, unknown> } | null
      if (!data || data.source !== 'hcm-plugin' || typeof data.type !== 'string') return
      if (JSON.stringify(data).length > MAX_MESSAGE) return
      const now = Date.now()
      if (now - windowStart.current > RATE_WINDOW_MS) { windowStart.current = now; callsInWindow.current = 0 }
      if (++callsInWindow.current > RATE_LIMIT) return

      if (data.type === 'ready') {
        void initState().then((state) => send({ source: 'hcm-host', type: 'init', payload: state }))
        return
      }
      if (data.type === 'navigate') {
        const pageId = typeof data.payload?.pageId === 'string' ? data.payload.pageId : ''
        if (pageIds.current.has(pageId)) contextRef.current.navigate(pageId)
        return
      }
      if (data.type === 'log') {
        const message = typeof data.payload?.message === 'string' ? data.payload.message.slice(0, 2000) : ''
        console.debug(`[plugin ${pluginId}] ${message}`)
        return
      }
      if (data.type !== 'call') return
      const requestId = typeof data.payload?.requestId === 'number' ? data.payload.requestId : 0
      const capability = typeof data.payload?.capability === 'string' ? data.payload.capability : ''
      void dispatchCapability(manifest, pluginId, capability, data.payload?.args, {
        ...contextRef.current,
        toast: (message) => { setToast(message); window.setTimeout(() => setToast(null), 3000) }
      }).then(
        (value) => send({ source: 'hcm-host', type: 'result', payload: { requestId, ok: true, value } }),
        (cause: unknown) => send({ source: 'hcm-host', type: 'result', payload: { requestId, ok: false, error: cause instanceof Error ? cause.message : String(cause) } })
      )
    }

    window.addEventListener('message', onMessage)
    void initState().then((state) => send({ source: 'hcm-host', type: 'update', payload: state }))
    return () => {
      alive = false
      window.removeEventListener('message', onMessage)
      send({ source: 'hcm-host', type: 'dispose' })
    }
  }, [pluginId, manifest, locale, effectiveTheme, selectedAccount?.id])

  const base = window.api.platform === 'win32' ? `http://hcmplug.localhost/${pluginId}/` : `hcmplug://${pluginId}/`
  const src = `${base}${entry.split('/').map(encodeURIComponent).join('/')}`

  return (
    <div className="relative h-full w-full">
      <iframe
        ref={frameRef}
        src={src}
        title={`${manifest.name} 插件`}
        className="h-full w-full border-0 bg-transparent"
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
      />
      {toast && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 z-20 -translate-x-1/2 rounded-xl px-4 py-2 text-[13px]" style={{ background: 'var(--glass-strong-bg, rgba(20,20,24,0.9))', color: 'var(--text-primary)' }}>
          {toast}
        </div>
      )}
    </div>
  )
}

export function PluginHomeOutlet({ context }: { context: PluginPageContext }): ReactNode {
  const { homes } = usePlugins()
  const home = homes[0]
  if (!home) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="glass-soft max-w-md rounded-2xl p-6 text-center">
          <h2 className="title mb-2">没有可用的主页插件</h2>
          <p className="caption">启用或安装一个提供主页的插件，或在插件管理器中恢复内置主页。</p>
        </div>
      </div>
    )
  }
  if (home.render) return <>{home.render(context)}</>
  return <PluginFrame pluginId={home.pluginId} manifest={home.manifest} entry={home.entry ?? 'dist/index.html'} context={context} />
}
