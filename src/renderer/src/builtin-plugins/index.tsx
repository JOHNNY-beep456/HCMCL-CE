// 内置插件注册表。所有功能页面必须从这里进入外壳；
// 内核（App / Sidebar / PluginOutlet）不得直接 import 具体页面。
import { lazy } from 'react'
import type { PluginManifest } from '@hcmcl/plugin-manifest'
import type { BuiltinPlugin, PluginPageContext, PluginSettingsSnapshot } from '../plugins/types'

const HomeRoute = lazy(() => import('../pages/CustomHomePage').then((m) => ({ default: m.HomeRoute })))
const HomepagePage = lazy(() => import('../pages/HomepagePage').then((m) => ({ default: m.HomepagePage })))
const ResourceDownloadPage = lazy(() => import('../pages/ResourceDownloadPage').then((m) => ({ default: m.ResourceDownloadPage })))
const InstancesPage = lazy(() => import('../pages/InstancesPage').then((m) => ({ default: m.InstancesPage })))
const InstanceManagePage = lazy(() => import('../pages/InstanceManagePage').then((m) => ({ default: m.InstanceManagePage })))
const AccountsPage = lazy(() => import('../pages/AccountsPage').then((m) => ({ default: m.AccountsPage })))
const DownloadsPage = lazy(() => import('../pages/DownloadsPage').then((m) => ({ default: m.DownloadsPage })))
const SettingsPage = lazy(() => import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const MultiplayerPage = lazy(() => import('../pages/MultiplayerPage').then((m) => ({ default: m.MultiplayerPage })))
const AiChatPage = lazy(() => import('../pages/AiChatPage').then((m) => ({ default: m.AiChatPage })))
const FeedbackPage = lazy(() => import('../pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })))
const AboutPage = lazy(() => import('../pages/AboutPage').then((m) => ({ default: m.AboutPage })))
const PluginMarketPage = lazy(() => import('../plugins/manager/PluginMarketPage').then((m) => ({ default: m.PluginMarketPage })))

function manifest(id: string, name: string, description: string, pages: Array<{ id: string; titleKey: string; icon: string; order: number }>, permissions: string[] = []): PluginManifest {
  return {
    schemaVersion: 1,
    id,
    name,
    version: '0.1.0',
    apiVersion: 1,
    description,
    author: { name: 'HCMCL CE' },
    license: 'GPL-3.0-or-later',
    repository: 'https://github.com/JOHNNY-beep456/HCMCL-CE',
    entry: { type: 'web', page: 'dist/index.html' },
    contributes: { pages: pages.map((page) => ({ ...page, entry: 'dist/index.html' })) },
    permissions: permissions as PluginManifest['permissions'],
    network: { origins: [] }
  }
}

const online = (settings: PluginSettingsSnapshot): boolean => settings.mode !== 'local'
const multiplayer = (settings: PluginSettingsSnapshot): boolean => settings.enableMultiplayer
const ai = (settings: PluginSettingsSnapshot): boolean => settings.aiEnabled

export const BUILTIN_PLUGINS: BuiltinPlugin[] = [
  {
    manifest: manifest('hcmcl.home', '启动', '启动游戏与运行状态', [{ id: 'home', titleKey: 'nav.home', icon: 'home', order: 0 }], ['accounts:read', 'versions:read', 'versions:launch', 'system:read']),
    pages: [{ id: 'home', titleKey: 'nav.home', icon: 'home', order: 0, render: (context: PluginPageContext) => <HomeRoute onManage={context.onManage} onNavigate={context.navigate} /> }],
    home: [{ id: 'hcmcl.home.default', priority: 100, render: (context) => <HomeRoute onManage={context.onManage} onNavigate={context.navigate} /> }]
  },
  {
    manifest: manifest('hcmcl.homepage', '主页', '自定义主页与主页市场', [{ id: 'homepage', titleKey: 'nav.homepage', icon: 'palette', order: 10 }], ['versions:read']),
    pages: [{ id: 'homepage', titleKey: 'nav.homepage', icon: 'palette', order: 10, render: () => <HomepagePage /> }]
  },
  {
    manifest: manifest('hcmcl.resources', '资源下载', '版本、模组、整合包与资源', [{ id: 'resources', titleKey: 'nav.resources', icon: 'cube', order: 20 }], ['resources:search', 'versions:install', 'modpack:import', 'modpack:export']),
    pages: [{ id: 'resources', titleKey: 'nav.resources', icon: 'cube', order: 20, visible: online, render: (context) => <ResourceDownloadPage initialTab={context.resourcePreset?.tab as never} presetSearch={context.resourcePreset?.search} /> }]
  },
  {
    manifest: manifest('hcmcl.instances', '实例', '实例目录、模组与存档管理', [{ id: 'instances', titleKey: 'nav.instances', icon: 'box', order: 30 }], ['instances:manage', 'versions:read', 'versions:install', 'files:gameDir']),
    pages: [
      { id: 'instances', titleKey: 'nav.instances', icon: 'box', order: 30, render: (context) => <InstancesPage onManage={(id) => context.onManage?.(id)} /> },
      { id: 'instances.manage', titleKey: 'nav.instances', icon: 'box', order: 31, hidden: true, render: (context) => context.managingId ? <InstanceManagePage versionId={context.managingId} onBack={() => context.onManage?.('')} onRename={(id) => context.onManage?.(id)} /> : null }
    ]
  },
  {
    manifest: manifest('hcmcl.accounts', '账号', '账号登录、离线账号与导入', [{ id: 'accounts', titleKey: 'nav.accounts', icon: 'user', order: 40 }], ['accounts:read', 'accounts:write']),
    pages: [{ id: 'accounts', titleKey: 'nav.accounts', icon: 'user', order: 40, render: () => <AccountsPage /> }]
  },
  {
    manifest: manifest('hcmcl.downloads', '进度', '下载任务与进度', [{ id: 'downloads', titleKey: 'nav.downloads', icon: 'download', order: 50 }], ['versions:read']),
    pages: [{ id: 'downloads', titleKey: 'nav.downloads', icon: 'download', order: 50, visible: online, render: () => <DownloadsPage /> }]
  },
  {
    manifest: manifest('hcmcl.settings', '设置', '启动器设置与插件设置', [{ id: 'settings', titleKey: 'nav.settings', icon: 'settings', order: 60 }], ['system:read']),
    protected: true,
    pages: [{ id: 'settings', titleKey: 'nav.settings', icon: 'settings', order: 60, render: () => <SettingsPage /> }]
  },
  {
    manifest: manifest('hcmcl.multiplayer', '联机', '联机大厅与好友联机', [{ id: 'multiplayer', titleKey: 'nav.multiplayer', icon: 'globe', order: 70 }], ['versions:read']),
    pages: [{ id: 'multiplayer', titleKey: 'nav.multiplayer', icon: 'globe', order: 70, visible: multiplayer, render: (context) => <MultiplayerPage onExit={() => context.navigate('home')} /> }]
  },
  {
    manifest: manifest('hcmcl.ai-chat', '对话', 'AI 助手对话', [{ id: 'chat', titleKey: 'nav.chat', icon: 'message', order: 80 }], ['accounts:read', 'versions:read']),
    pages: [{ id: 'chat', titleKey: 'nav.chat', icon: 'message', order: 80, visible: ai, render: () => <AiChatPage /> }]
  },
  {
    manifest: manifest('hcmcl.plugin-market', '插件市场', '浏览、安装与更新社区插件', [{ id: 'plugin-market', titleKey: 'nav.pluginMarket', icon: 'download', order: 90 }], ['system:read']),
    pages: [{ id: 'plugin-market', titleKey: 'nav.pluginMarket', icon: 'download', order: 90, visible: online, render: () => <PluginMarketPage /> }]
  },
  {
    manifest: manifest('hcmcl.feedback', '反馈', '问题反馈与建议', [{ id: 'feedback', titleKey: 'nav.feedback', icon: 'message', order: 95 }], ['system:read']),
    pages: [{ id: 'feedback', titleKey: 'nav.feedback', icon: 'message', order: 95, render: () => <FeedbackPage /> }]
  },
  {
    manifest: manifest('hcmcl.about', '关于', '版本、协议与致谢', [{ id: 'about', titleKey: 'nav.about', icon: 'info', order: 100 }], ['system:read']),
    pages: [{ id: 'about', titleKey: 'nav.about', icon: 'info', order: 100, visible: online, render: () => <AboutPage /> }]
  }
]
