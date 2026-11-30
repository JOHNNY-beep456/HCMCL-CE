// 插件管理器（内核页面）：零插件也能进入；内置插件标记受保护，市场插件可启停/卸载。
import { useState } from 'react'
import type { InstalledPlugin } from '@shared/types'
import { Button, Icon, Spinner } from '../../components/ui'
import { setNavOrder, usePluginNav } from '../../components/Sidebar'
import { useApp } from '../../store'
import { usePlugins } from '../provider'
import { PluginConsent } from '../consent'

export function PluginManagerPage(): JSX.Element {
  const { t, settings } = useApp()
  const { loading, error, builtins, external, installFile, remove, setEnabled, setBuiltinEnabled, builtinEnabled, refresh } = usePlugins()
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [consent, setConsent] = useState<InstalledPlugin | null>(null)
  // 侧栏排序：内核入口 `_plugins` 固定最后，不参与排序。
  const nav = usePluginNav().filter((item) => item.id !== '_plugins')
  const moveNav = (index: number, delta: number): void => {
    const ids = nav.map((item) => item.id)
    const target = index + delta
    if (target < 0 || target >= ids.length) return
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    setNavOrder(ids)
  }

  const run = async (key: string, action: () => Promise<void>): Promise<void> => {
    setBusy(key)
    setMessage(null)
    try { await action() } catch (cause) { setMessage(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(null) }
  }

  const installLocal = async (): Promise<void> => {
    const path = await window.api.shell.pickFile([{ name: 'HCMCL CE 插件', extensions: ['hcmplug'] }])
    if (!path) return
    await run('install', async () => {
      const plugin = await installFile(path)
      setConsent(plugin)
      setMessage(`已安装 ${plugin.manifest.name}`)
    })
  }

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col gap-4 overflow-y-auto p-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="display">{t('plugins.manager.title')}</h1>
          <p className="caption mt-1">{t('plugins.manager.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <Button icon="refresh" onClick={() => void refresh()} disabled={busy !== null}>{t('ins.refresh')}</Button>
          <Button variant="primary" icon="download" onClick={() => void installLocal()} disabled={busy !== null}>{t('plugins.manager.installLocal')}</Button>
        </div>
      </header>

      {loading && <div className="flex items-center gap-2 py-4 text-[13px]"><Spinner size={15} />{t('plugins.manager.loading')}</div>}
      {error && <p className="rounded-xl p-3 text-[13px]" style={{ background: 'rgba(255,69,58,0.14)', color: 'var(--fill-danger)' }}>{error}</p>}
      {message && <p className="glass-soft rounded-xl p-3 text-[13px]">{message}</p>}

      <section className="glass-soft rounded-2xl p-4">
        <h2 className="title mb-3">{t('plugins.manager.builtin')}</h2>
        <div className="space-y-2">
          {builtins.map((plugin) => {
            // 内置插件的 manifest 名称是源码里的中文，显示时优先走页面标题键，保证三语一致。
            const titleKey = plugin.pages?.[0]?.titleKey
            const label = titleKey ? t(titleKey) : plugin.manifest.name
            return (
              <div key={plugin.manifest.id} className="flex items-center gap-3 rounded-xl px-3 py-2" style={{ background: 'var(--glass-soft-bg, rgba(255,255,255,0.04))' }}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold">{label}</p>
                  <p className="caption truncate">{plugin.manifest.id} · {plugin.manifest.version}</p>
                </div>
                <span className="caption shrink-0">{plugin.protected || plugin.manifest.id === 'hcmcl.settings' ? t('plugins.manager.protected') : t('plugins.manager.builtinTag')}</span>
                {!plugin.protected && plugin.manifest.id !== 'hcmcl.settings' && (
                  <Button size="sm" disabled={busy !== null} onClick={() => setBuiltinEnabled(plugin.manifest.id, !builtinEnabled(plugin.manifest.id))}>
                    {builtinEnabled(plugin.manifest.id) ? t('plugins.manager.disable') : t('plugins.manager.enable')}
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      </section>

      <section className="glass-soft rounded-2xl p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="title">{t('plugins.manager.navOrder')}</h2>
          <Button size="sm" icon="refresh" disabled={busy !== null} onClick={() => setNavOrder([])}>
            {t('plugins.manager.resetOrder')}
          </Button>
        </div>
        <p className="caption mb-2">{t('plugins.manager.navOrderHint')}</p>
        {nav.length === 0 ? <p className="caption">—</p> : (
          <div className="space-y-1">
            {nav.map((item, index) => (
              <div key={item.id} className="flex items-center gap-2 rounded-xl px-3 py-1.5" style={{ background: 'var(--glass-soft-bg, rgba(255,255,255,0.04))' }}>
                <Icon name={item.icon} size={16} />
                <span className="min-w-0 flex-1 truncate text-[13px]">{item.label}</span>
                <Button
                  size="sm"
                  icon="chevronUp"
                  aria-label={t('plugins.manager.moveUp')}
                  title={t('plugins.manager.moveUp')}
                  disabled={busy !== null || index === 0}
                  onClick={() => moveNav(index, -1)}
                />
                <Button
                  size="sm"
                  icon="chevronDown"
                  aria-label={t('plugins.manager.moveDown')}
                  title={t('plugins.manager.moveDown')}
                  disabled={busy !== null || index === nav.length - 1}
                  onClick={() => moveNav(index, 1)}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="glass-soft rounded-2xl p-4">
        <h2 className="title mb-3">{t('plugins.manager.installed')}</h2>
        {external.length === 0 ? <p className="caption">{t('plugins.manager.empty')}</p> : (
          <div className="space-y-2">
            {external.map((plugin) => (
              <div key={plugin.id} className="flex flex-wrap items-center gap-3 rounded-xl px-3 py-2" style={{ background: 'var(--glass-soft-bg, rgba(255,255,255,0.04))' }}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold">{plugin.manifest.name}</p>
                  <p className="caption truncate">{plugin.id} · {plugin.version} · {plugin.source === 'market' ? t('plugins.manager.sourceMarket') : t('plugins.manager.sourceFile')}</p>
                  <p className="caption truncate">{t('plugins.manager.permissions')}: {(plugin.manifest.permissions ?? []).join(', ') || t('plugins.manager.none')}</p>
                </div>
                <Button size="sm" disabled={busy !== null} onClick={() => void run(plugin.id, () => setEnabled(plugin.id, !plugin.enabled))}>
                  {plugin.enabled ? t('plugins.manager.disable') : t('plugins.manager.enable')}
                </Button>
                <Button size="sm" disabled={busy !== null} onClick={() => { if (window.confirm(t('plugins.manager.confirmRemove', { name: plugin.manifest.name }))) void run(plugin.id, () => remove(plugin.id, true)) }}>
                  {t('plugins.manager.remove')}
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="caption">{t('plugins.manager.dataHint')}</p>
      {settings.mode === 'local' && <p className="caption">{t('plugins.manager.localHint')}</p>}

      {consent && (
        <PluginConsent
          manifest={consent.manifest}
          onAccept={() => setConsent(null)}
          onReject={() => { const target = consent; setConsent(null); void run(target.id, () => setEnabled(target.id, false)) }}
        />
      )}
    </div>
  )
}
