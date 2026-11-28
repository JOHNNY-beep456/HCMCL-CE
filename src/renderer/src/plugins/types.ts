// 插件渲染层类型：内置插件用编译期 React 组件，市场插件用沙箱 iframe。
import type { ReactNode } from 'react'
import type { PluginManifest } from '@hcmcl/plugin-manifest'
import type { InstalledPlugin, PluginMarketDetail, PluginMarketItem } from '@shared/types'

export type PluginPermission = PluginManifest['permissions'] extends Array<infer T> ? T : string

export interface PluginPageContext {
  navigate: (pageId: string) => void
  onManage?: (versionId: string) => void
  managingId?: string | null
  resourcePreset?: { tab: string; search: string } | null
}

export interface PluginPageDefinition {
  id: string
  titleKey: string
  icon?: string
  order: number
  /** 不出现在侧栏，仅由内部跳转进入。 */
  hidden?: boolean
  /** 返回 false 时隐藏入口并拒绝路由。 */
  visible?: (settings: PluginSettingsSnapshot) => boolean
  entry?: string
  render?: (context: PluginPageContext) => ReactNode
}

export interface PluginHomeDefinition {
  id: string
  priority: number
  entry?: string
  render?: (context: PluginPageContext) => ReactNode
}

export interface PluginSettingsDefinition {
  id: string
  titleKey: string
  schema: unknown[]
  render: () => ReactNode
}

export interface BuiltinPlugin {
  manifest: PluginManifest
  protected?: boolean
  pages?: PluginPageDefinition[]
  home?: PluginHomeDefinition[]
  settings?: PluginSettingsDefinition[]
}

export interface PluginSettingsSnapshot {
  mode: string
  enableMultiplayer: boolean
  aiEnabled: boolean
}

export interface ResolvedPage extends PluginPageDefinition {
  pluginId: string
  kind: 'builtin' | 'market'
  manifest: PluginManifest
}

export interface PluginContextValue {
  loading: boolean
  error: string | null
  builtins: BuiltinPlugin[]
  external: InstalledPlugin[]
  pages: ResolvedPage[]
  homes: Array<PluginHomeDefinition & { pluginId: string; kind: 'builtin' | 'market'; manifest: PluginManifest }>
  settingsSections: Array<PluginSettingsDefinition & { pluginId: string }>
  defaultPageId: string
  refresh: () => Promise<void>
  installFile: (path: string) => Promise<InstalledPlugin>
  installMarket: (id: string, version?: string) => Promise<InstalledPlugin>
  remove: (id: string, keepData?: boolean) => Promise<void>
  setEnabled: (id: string, enabled: boolean) => Promise<void>
  setBuiltinEnabled: (id: string, enabled: boolean) => void
  builtinEnabled: (id: string) => boolean
  marketList: (query?: string, page?: number) => Promise<{ plugins: PluginMarketItem[]; page?: number; total?: number }>
  marketDetail: (id: string) => Promise<PluginMarketDetail>
  marketUpdates: () => Promise<Array<{ id: string; current: string; latest: string }>>
}
