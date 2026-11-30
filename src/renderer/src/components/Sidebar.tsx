import { useSyncExternalStore } from 'react'
import { motion } from 'motion/react'
import { Icon, Avatar } from './ui'
import { useApp } from '../store'
import { useRuntime } from '../runtime'
import { useHomepageProbe } from '../pages/customhome/probe'
import { usePlugins } from '../plugins/provider'

/** 页面 id 由插件贡献决定；内核只保留 `_plugins` 与 `_safe-mode`。 */
export type PageId = string

export interface NavItem { id: string; label: string; icon: string }

/** 侧栏排序保存在本地：页面 id 数组，未列出的页面按插件贡献的 order 追加在后。 */
const NAV_ORDER_KEY = 'hcmcl.ce.navOrder'
const NAV_ORDER_EVENT = 'hcmcl:nav-order'

// `useSyncExternalStore` 要求 getSnapshot 在数据未变时返回同一个引用，
// 否则 React 会判定快照持续变化而反复渲染；这里缓存解析结果。
const EMPTY_ORDER: string[] = []
let navOrderCache: string[] | null = null

function readNavOrder(): string[] {
  if (navOrderCache) return navOrderCache
  try {
    const raw = window.localStorage.getItem(NAV_ORDER_KEY)
    const value = raw ? JSON.parse(raw) : []
    navOrderCache = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  } catch { navOrderCache = EMPTY_ORDER }
  return navOrderCache
}

/** 保存侧栏顺序并通知所有订阅者（侧栏 / 顶部导航 / Win10 桌面同步刷新）。 */
export function setNavOrder(ids: string[]): void {
  try { window.localStorage.setItem(NAV_ORDER_KEY, JSON.stringify(ids)) } catch { /* 私人模式忽略 */ }
  navOrderCache = [...ids]
  window.dispatchEvent(new Event(NAV_ORDER_EVENT))
}

function subscribeNavOrder(callback: () => void): () => void {
  // 其它窗口改写 localStorage 时 `storage` 事件不会带新值，先失效缓存再通知。
  const onStorage = (): void => { navOrderCache = null; callback() }
  window.addEventListener(NAV_ORDER_EVENT, callback)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(NAV_ORDER_EVENT, callback)
    window.removeEventListener('storage', onStorage)
  }
}

function useNavOrder(): string[] {
  return useSyncExternalStore(subscribeNavOrder, readNavOrder, () => EMPTY_ORDER)
}

/** 按用户保存的顺序排列；未保存过的条目保持插件贡献的原始顺序。 */
function applyNavOrder(items: NavItem[], order: string[]): NavItem[] {
  if (order.length === 0) return items
  const rank = new Map(order.map((id, index) => [id, index]))
  return [...items].sort((left, right) => {
    const a = rank.get(left.id) ?? Number.MAX_SAFE_INTEGER
    const b = rank.get(right.id) ?? Number.MAX_SAFE_INTEGER
    return a - b
  })
}

/** 侧栏与 Win10 桌面共用：内置/市场插件页面 + 内核插件管理器入口。 */
export function usePluginNav(): NavItem[] {
  const { pages } = usePlugins()
  const { t } = useApp()
  const order = useNavOrder()
  const items: NavItem[] = pages.map((page) => ({ id: page.id, label: t(page.titleKey), icon: page.icon ?? 'cube' }))
  return [
    ...applyNavOrder(items, order),
    { id: '_plugins', label: t('nav.pluginManager'), icon: 'settings' }
  ]
}

function isPageVisible(nav: NavItem[], page: string): boolean {
  return nav.some((item) => item.id === page)
}

export function Sidebar({
  active,
  onNavigate,
  side = 'left'
}: {
  active: PageId
  onNavigate: (p: PageId) => void
  /** 竖栏贴哪一边：左侧是默认布局，右侧时把外边距镜像过去。 */
  side?: 'left' | 'right'
}): JSX.Element {
  const { accounts, selectedAccount, settings, homepageUpdates, t } = useApp()
  const { downloads } = useRuntime()
  const probe = useHomepageProbe()
  const nav = usePluginNav()
  // 主页联网核对不再弹窗：图标闪烁就是状态——闪=正在核对，持续闪=需要用户处理。
  const homePulsing = !!settings.homepageId && (probe.phase === 'checking' || probe.phase === 'attention')
  const homeTitle =
    !homePulsing ? undefined : probe.phase === 'checking' ? t('ch.checking') : t('ch.needsConfirm')

  return (
    <aside className={`app-sidebar flex h-full flex-col gap-3 p-4 ${side === 'left' ? 'pr-1' : 'pl-1'}`}>
      <nav className="glass-strong flex-1 rounded-[26px] p-2.5">
        <div className="flex flex-col gap-1">
          {nav.map((item) => {
            const isActive = active === item.id
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                title={item.id === 'home' ? homeTitle : undefined}
                className="relative flex items-center gap-3 rounded-[16px] px-3.5 py-2.5 text-left no-drag"
                style={{ color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)' }}
              >
                {isActive && (
                  <motion.span
                    layoutId="nav-active"
                    className="mica absolute inset-0 rounded-[16px]"
                    transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span
                  className="relative z-10"
                  style={item.id === 'home' && homePulsing ? { color: 'var(--fill-primary)' } : undefined}
                >
                  <Icon name={item.icon} size={19} className={item.id === 'home' && homePulsing ? 'nav-blink' : undefined} />
                </span>
                <span className="relative z-10 text-[14px] font-medium">{item.label}</span>
                {item.id === 'downloads' && downloads.length > 0 && (
                  <span
                    className="relative z-10 ml-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white"
                    style={{ background: 'var(--fill-primary)' }}
                  >
                    {downloads.length}
                  </span>
                )}
                {item.id === 'homepage' && homepageUpdates.length > 0 && (
                  <span
                    className="relative z-10 ml-auto h-5 min-w-5 rounded-full px-1 text-center text-[11px] font-bold leading-5 text-white"
                    style={{ background: 'var(--fill-danger)' }}
                  >
                    {homepageUpdates.length}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </nav>
      <button
        onClick={() => onNavigate('accounts')}
        className="glass-strong flex items-center gap-2.5 rounded-[22px] p-2.5 text-left no-drag"
        disabled={!isPageVisible(nav, 'accounts')}
      >
        {selectedAccount ? (
          <>
            <Avatar skinUrl={selectedAccount.skinUrl} name={selectedAccount.name} size={34} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{selectedAccount.name}</span>
              <span className="caption block truncate">{t('nav.accounts')} · {accounts.length}</span>
            </span>
          </>
        ) : (
          <>
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full" style={{ background: 'var(--glass-soft-bg, rgba(255,255,255,0.08))' }}>
              <Icon name="user" size={17} />
            </span>
            <span className="caption min-w-0 flex-1 truncate">{t('nav.accounts')}</span>
          </>
        )}
      </button>
    </aside>
  )
}

/**
 * 横向导航栏（导航栏位置 = 上 / 下）：把竖栏换成一条「圆弧长条」（全圆角胶囊）横向导航。
 * 条目过多时横向滚动；右侧固定放运行模式徽标与账号入口，不随滚动移动。
 */
export function TopNav({
  active,
  onNavigate,
  side = 'top'
}: {
  active: PageId
  onNavigate: (p: PageId) => void
  /** 贴上边还是下边：决定内外边距朝向，避免下方导航栏贴着窗口底边。 */
  side?: 'top' | 'bottom'
}): JSX.Element {
  const { accounts, selectedAccount, settings, homepageUpdates, t } = useApp()
  const { downloads } = useRuntime()
  const probe = useHomepageProbe()
  const nav = usePluginNav()
  const homePulsing = !!settings.homepageId && (probe.phase === 'checking' || probe.phase === 'attention')
  const homeTitle =
    !homePulsing ? undefined : probe.phase === 'checking' ? t('ch.checking') : t('ch.needsConfirm')

  return (
    <div className={`app-topnav shrink-0 px-4 ${side === 'top' ? 'pb-1 pt-3' : 'pb-3 pt-1'}`}>
      <nav className="glass-strong flex items-center gap-2 rounded-full p-2">
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {nav.map((item) => {
            const isActive = active === item.id
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                title={item.id === 'home' ? homeTitle : undefined}
                className="relative flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 no-drag"
                style={{ color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)' }}
              >
                {isActive && (
                  <motion.span
                    layoutId={`topnav-active-${side}`}
                    className="mica absolute inset-0 rounded-full"
                    transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }}
                  />
                )}
                <span className="relative z-10" style={item.id === 'home' && homePulsing ? { color: 'var(--fill-primary)' } : undefined}>
                  <Icon name={item.icon} size={17} className={item.id === 'home' && homePulsing ? 'nav-blink' : undefined} />
                </span>
                <span className="relative z-10 text-[13px] font-medium">{item.label}</span>
                {item.id === 'downloads' && downloads.length > 0 && (
                  <span className="relative z-10 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white" style={{ background: 'var(--fill-primary)' }}>
                    {downloads.length}
                  </span>
                )}
                {item.id === 'homepage' && homepageUpdates.length > 0 && (
                  <span className="relative z-10 h-5 min-w-5 rounded-full px-1 text-center text-[11px] font-bold leading-5 text-white" style={{ background: 'var(--fill-danger)' }}>
                    {homepageUpdates.length}
                  </span>
                )}
              </button>
            )
          })}
        </div>
        <span className="mica flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5">
          <Avatar skinUrl={selectedAccount?.skinUrl} name={selectedAccount?.name ?? '?'} size={24} />
          <span className="caption max-w-[120px] truncate">{selectedAccount?.name ?? t('nav.accounts')}</span>
          {accounts.length > 1 && <span className="caption">+{accounts.length - 1}</span>}
        </span>
      </nav>
    </div>
  )
}
