// 兼容外壳入口：真正的页面解析在 plugins/outlet；实例管理页也由 instances 插件贡献。
import type { ReactNode } from 'react'
import { PluginOutlet } from '../plugins/outlet'
import type { PluginPageContext } from '../plugins/types'

/** 资源下载页的预置定位（引导安装时使用）。 */
export type ResourcePreset = { tab: 'versions'; search: string } | null

export function PageFallback(): JSX.Element {
  return <div className="h-full" aria-busy="true" />
}

export function renderPage(
  page: string,
  onManage: (versionId: string) => void,
  resourcePreset: ResourcePreset,
  onNavigate?: (page: string) => void
): ReactNode {
  const context: PluginPageContext = {
    navigate: onNavigate ?? (() => undefined),
    onManage,
    resourcePreset: resourcePreset ? { tab: resourcePreset.tab, search: resourcePreset.search } : null
  }
  return <PluginOutlet page={page} context={context} />
}

export function renderManagePage(
  versionId: string,
  onBack: () => void,
  onRename: (versionId: string) => void
): ReactNode {
  const context: PluginPageContext = {
    navigate: () => undefined,
    managingId: versionId,
    onManage: (id) => { if (id) onRename(id); else onBack() }
  }
  return <PluginOutlet page="instances.manage" context={context} />
}
