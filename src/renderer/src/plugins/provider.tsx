// 插件状态提供者：合并编译期内置插件与运行时安装的市场插件，
// 生成导航页面、主页与设置分区；所有安装操作完成后统一刷新注册表。
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useApp } from '../store'
import { BUILTIN_PLUGINS } from '../builtin-plugins'
import type { InstalledPlugin, PluginMarketDetail, PluginMarketItem } from '@shared/types'
import type { BuiltinPlugin, PluginContextValue, PluginHomeDefinition, PluginPageDefinition, ResolvedPage } from './types'
import type { PluginManifest } from '@hcmcl/plugin-manifest'

type PluginHomeList = Array<PluginHomeDefinition & { pluginId: string; kind: 'builtin' | 'market'; manifest: PluginManifest }>

const PluginContext = createContext<PluginContextValue | null>(null)
const BUILTIN_KEY = 'hcmcl.ce.disabledBuiltins'

function readDisabled(): Set<string> {
  try {
    const raw = window.localStorage.getItem(BUILTIN_KEY)
    const value = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])
  } catch { return new Set() }
}

export function usePlugins(): PluginContextValue {
  const value = useContext(PluginContext)
  if (!value) throw new Error('usePlugins must be used inside PluginProvider')
  return value
}

export function PluginProvider({ children }: { children: ReactNode }): JSX.Element {
  const { settings } = useApp()
  const builtins = useMemo<BuiltinPlugin[]>(() => BUILTIN_PLUGINS, [])
  const [external, setExternal] = useState<InstalledPlugin[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [disabledBuiltins, setDisabledBuiltins] = useState<Set<string>>(() => readDisabled())

  const setBuiltinEnabled = useCallback((id: string, enabled: boolean): void => {
    setDisabledBuiltins((current) => {
      const next = new Set(current)
      if (enabled) next.delete(id)
      else next.add(id)
      try { window.localStorage.setItem(BUILTIN_KEY, JSON.stringify([...next])) } catch { /* 私人模式忽略 */ }
      return next
    })
  }, [])

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const list = await window.api.plugins.list()
      setExternal(Array.isArray(list) ? list : [])
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let alive = true
    void refresh()
    const off = typeof window.api.plugins.onChanged === 'function'
      ? window.api.plugins.onChanged(() => { if (alive) void refresh() })
      : () => undefined
    return () => { alive = false; off() }
  }, [refresh])

  const snapshot = { mode: settings.mode, enableMultiplayer: settings.enableMultiplayer, aiEnabled: settings.aiEnabled }

  const pages = useMemo<ResolvedPage[]>(() => {
    const out: ResolvedPage[] = []
    for (const plugin of builtins) {
      if (disabledBuiltins.has(plugin.manifest.id) && !plugin.protected) continue
      for (const page of plugin.pages ?? []) {
        if (page.hidden) continue
        if (page.visible && !page.visible(snapshot)) continue
        out.push({ ...page, pluginId: plugin.manifest.id, kind: 'builtin', manifest: plugin.manifest })
      }
    }
    for (const installed of external) {
      if (!installed.enabled) continue
      for (const page of installed.manifest.contributes?.pages ?? []) {
        if (page.protected) continue
        out.push({
          id: page.id,
          titleKey: page.titleKey,
          icon: page.icon,
          order: page.order ?? 500,
          entry: page.entry,
          pluginId: installed.id,
          kind: 'market',
          manifest: installed.manifest
        })
      }
    }
    return out.sort((left, right) => left.order - right.order || left.pluginId.localeCompare(right.pluginId))
  }, [builtins, external, snapshot.mode, snapshot.enableMultiplayer, snapshot.aiEnabled, disabledBuiltins])

  const homes = useMemo(() => {
    const out: PluginHomeList = []
    for (const plugin of builtins) {
      if (disabledBuiltins.has(plugin.manifest.id) && !plugin.protected) continue
      for (const home of plugin.home ?? []) {
        out.push({ ...home, pluginId: plugin.manifest.id, kind: 'builtin', manifest: plugin.manifest })
      }
    }
    for (const installed of external) {
      if (!installed.enabled) continue
      for (const home of installed.manifest.contributes?.home ?? []) {
        out.push({
          id: home.id,
          priority: home.priority ?? 100,
          entry: home.entry,
          pluginId: installed.id,
          kind: 'market',
          manifest: installed.manifest
        })
      }
    }
    return out.sort((left, right) => right.priority - left.priority)
  }, [builtins, external, disabledBuiltins])

  const settingsSections = useMemo(() => {
    const out: Array<{ id: string; titleKey: string; schema: unknown[]; render: () => ReactNode; pluginId: string }> = []
    for (const plugin of builtins) {
      if (disabledBuiltins.has(plugin.manifest.id) && !plugin.protected) continue
      for (const section of plugin.settings ?? []) out.push({ ...section, pluginId: plugin.manifest.id })
    }
    return out
  }, [builtins, disabledBuiltins])

  const defaultPageId = useMemo(() => pages.find((page) => page.id === 'home')?.id ?? pages[0]?.id ?? 'home', [pages])

  const value: PluginContextValue = {
    loading,
    error,
    builtins,
    external,
    pages,
    homes,
    settingsSections,
    defaultPageId,
    refresh,
    installFile: async (path) => { const plugin = await window.api.plugins.installFile(path); await refresh(); return plugin },
    installMarket: async (id, version) => { const plugin = await window.api.plugins.installMarket(id, version); await refresh(); return plugin },
    remove: async (id, keepData) => { await window.api.plugins.remove(id, keepData); await refresh() },
    setEnabled: async (id, enabled) => { await window.api.plugins.setEnabled(id, enabled); await refresh() },
    setBuiltinEnabled,
    builtinEnabled: (id) => !disabledBuiltins.has(id),
    marketList: (query, page) => window.api.plugins.marketList(query, page) as Promise<{ plugins: PluginMarketItem[]; page?: number; total?: number }>,
    marketDetail: (id) => window.api.plugins.marketDetail(id) as Promise<PluginMarketDetail>,
    marketUpdates: () => window.api.plugins.marketUpdates()
  }

  return <PluginContext.Provider value={value}>{children}</PluginContext.Provider>
}

export type { PluginPageDefinition }
