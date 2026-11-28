// 页面出口：内核只认识页面 id；内置插件返回编译期组件，市场插件进入沙箱。
import { Suspense, lazy, type ReactNode } from 'react'
import { usePlugins } from './provider'
import { PluginFrame } from './sandbox'
import type { PluginPageContext } from './types'

const PluginManagerPage = lazy(() => import('./manager/PluginManagerPage').then((m) => ({ default: m.PluginManagerPage })))
const PluginSafeModePage = lazy(() => import('./manager/PluginSafeModePage').then((m) => ({ default: m.PluginSafeModePage })))

function Fallback(): JSX.Element { return <div className="h-full" aria-busy="true" /> }

export function PluginOutlet({ page, context }: { page: string; context: PluginPageContext }): JSX.Element {
  const { pages, defaultPageId } = usePlugins()

  if (page === '_plugins') {
    return <Suspense fallback={<Fallback />}><PluginManagerPage /></Suspense>
  }
  if (page === '_safe-mode') {
    return <Suspense fallback={<Fallback />}><PluginSafeModePage /></Suspense>
  }

  const resolved = pages.find((item) => item.id === page)
  if (!resolved) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="glass-soft max-w-md rounded-2xl p-6 text-center">
          <h2 className="title mb-2">页面插件不可用</h2>
          <p className="caption mb-4">该页面由插件提供，但插件已被禁用、卸载或启动失败。</p>
          <button className="glass-soft rounded-xl px-4 py-2 text-[13px]" onClick={() => context.navigate(defaultPageId)}>返回默认页面</button>
        </div>
      </div>
    )
  }

  const content: ReactNode = resolved.render
    ? resolved.render(context)
    : <PluginFrame pluginId={resolved.pluginId} manifest={resolved.manifest} entry={resolved.entry ?? 'dist/index.html'} context={context} />

  return <Suspense fallback={<Fallback />}>{content}</Suspense>
}

export function PluginHomeOutlet({ context }: { context: PluginPageContext }): JSX.Element {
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
  return <Suspense fallback={<Fallback />}>{home.render ? home.render(context) : <PluginFrame pluginId={home.pluginId} manifest={home.manifest} entry={home.entry ?? 'dist/index.html'} context={context} />}</Suspense>
}
