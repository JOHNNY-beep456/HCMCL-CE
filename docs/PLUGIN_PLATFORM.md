# HCMCL CE：一切皆插件的社区版启动器 + 插件平台

> 计划范围：在现有工作区的空目录 `HCMCL CE/` 中创建独立仓库 `JOHNNY-beep456/HCMCL-CE`（GPL-3.0-or-later），
> 以当前 HCMCL `0.8.3-dev2` 为基线做「一切皆插件」重构，并新建 TypeScript 服务端（插件市场、介绍页、插件开发文档）。
> 文中所有路径默认相对于新仓库根目录 `HCMCL CE/`。

---

## 1. 摘要

- **新仓库**：`HCMCL CE/` 子目录，独立 Git 仓库；父仓库 `.gitignore` 排除该目录；GitHub 公开仓库 `JOHNNY-beep456/HCMCL-CE`，许可证 `GPL-3.0-or-later`。
- **产品形态**：独立应用 `HCMCL CE`，版本从 `0.1.0-dev1` 开始；Tauri identifier 改为 `top.johnnyblog.hcmcl.ce`，可与现有 HCMCL 并存，数据目录互不影响。
- **插件运行时**：隔离 HTML/JS + 能力桥。插件 UI 运行在 `sandbox="allow-scripts"`（无 `allow-same-origin`）的 iframe 中，经 `window.hcm` SDK 与宿主 postMessage 通信；宿主按 manifest 权限逐项放行既有能力，不向插件暴露 `window.api`、Node、Tauri 或通用 `invoke`。
- **一次性全量插件化**：现有全部功能页面与工作流迁入内置插件包；外壳只保留内核（插件宿主、能力代理、存储、下载/启动原语、插件管理器、安全模式、设置宿主）。导航、路由、设置项全部由插件贡献生成，不再有硬编码功能入口。
- **服务端**：单仓 `server/`，Node 22 + Fastify + Drizzle + SQLite（可切 Postgres）+ 本地/S3 兼容对象存储；GitHub OAuth 开发者后台、上传校验、人工审核、市场 API；Astro + Starlight 提供介绍页、市场页面与插件开发文档。
- **首版平台**：Windows / macOS / Linux 桌面三平台；Android 保持同一插件架构但延后到 CE 0.2。

---

## 2. 当前状态分析（已核对）

| 事实 | 位置 | 对 CE 的影响 |
| --- | --- | --- |
| Tauri IPC 通道白名单由 `build.rs` 从 `src/tauri/types.ts` 生成，Rust 侧 `launcher_call_inner` 顺序分发 | `src-tauri/build.rs:39-51`、`src-tauri/src/lib.rs:151-157`、`:452-470`、`src/tauri/types.ts:7-55` | 插件管理通道必须进入同一白名单与计数测试；不能新增任意调用通道 |
| 导航与页面是硬编码 | `src/renderer/src/components/Sidebar.tsx:7-34`、`src/renderer/src/pages/router.tsx:63-117`、`src/renderer/src/App.tsx:29-61` | 必须改成插件贡献驱动的导航与路由 |
| 已有成熟的 iframe 沙箱、CSP 注入、SDK 与 postMessage 能力桥 | `src/shared/srcdoc.ts`、`src/renderer/src/pages/customhome/{sandbox,security,bridge,sdk,session,frame}.ts(x)` | 直接作为插件运行时基础，扩展为多文件插件与权限模型 |
| 已有一次性子框架票据、来源/导航校验自定义协议 | `src-tauri/src/homepage/protocol.rs:1-100`、`src-tauri/src/lib.rs:585` | 复用为 `hcmplug://` 插件资源协议与每帧票据 |
| 已有静态 + 运行时危险行为检测 | `src/shared/homepage-runtime.ts`、`src-tauri/src/homepage/analyzer.rs` | 扩展为插件安装扫描与运行时探针，但不作为唯一安全边界 |
| 设置是单一真源，`SETTINGS_DEFS` 自动渲染 | `src/shared/settings.ts:1-20` | 插件设置贡献应接入同一套控件描述，避免另起一套设置页 |
| 存储为 `storage-state.json` + 系统 keyring，数据根可注入 | `src-tauri/src/storage.rs`（`data_root_for_backend`、`settings_for_backend`） | 新增插件注册表与插件私有存储，沿用同一数据根与秘密存储 |
| 现有服务端是 PHP 单页/API，含主页脚本市场 | `server/index.php`、`server/api.php:136-203`、`server/market.php`、`server/submit.php` | 旧服务继续服务旧版 HCMCL；CE 新建 TypeScript 服务端，不混用 |
| 当前根许可证是自定义协议，不是 GPL | `LICENSE` | CE 仓库换成 GPL-3.0 全文，并补 NOTICE / 第三方许可清单 |
| 空目录 `HCMCL CE/` 已存在；`gh` 已登录 `JOHNNY-beep456`（含 repo 权限） | 工作区 | 可直接初始化并创建远程仓库 |
| 桌面三平台 CI 已具备 | `.github/workflows/build-tauri.yml` | CE 复用并裁剪：保留三桌面平台，移除 Store/MSIX 通道 |

---

## 3. 关键决策与边界

### 3.1 内核 / 插件边界

「一切皆插件」的落地定义：**所有功能入口、页面、工作流、设置项都是插件贡献；内核只保留无法安全插件化的原语与恢复能力。**

内核（不可插件化，CE 0.1 固定）：

- Tauri 进程、窗口生命周期、单实例、托盘/更新/协议弹窗；
- IPC 白名单与能力代理；
- 存储（设置、账号秘密、插件私有数据）、日志；
- 下载引擎、版本解析/启动进程、Java/运行时管理、Modrinth/整合包底层访问；
- 插件宿主：安装/校验/启用/禁用/卸载、资源协议、沙箱、权限同意；
- 插件管理器页面 `_plugins` 与安全模式页面 `_safe-mode`（零插件也能进入）；
- 设置宿主页面（渲染插件设置贡献）——作为**受保护内置插件** `hcmcl.settings` 提供，但不能被禁用。

插件（CE 0.1 全部迁移为内置插件包）：

`hcmcl.home`、`hcmcl.homepage`、`hcmcl.resources`、`hcmcl.instances`、`hcmcl.accounts`、`hcmcl.downloads`、`hcmcl.settings`（受保护）、`hcmcl.multiplayer`、`hcmcl.ai-chat`、`hcmcl.feedback`、`hcmcl.about`、`hcmcl.plugin-market`。

### 3.2 插件信任等级

| 等级 | 来源 | UI 形态 | 权限 |
| --- | --- | --- | --- |
| `builtin` | 随安装包分发、编译进应用 | 编译期 React 组件，经同一贡献契约注册 | 仍按 manifest 权限逐项检查；`protected` 插件不可禁用 |
| `market` | 市场或本地 `.hcmplug` | 沙箱 iframe + `window.hcm` SDK | 默认零权限，安装时逐项同意 |

`market` 插件不能使用编译期 React 组件；两者共享 manifest、权限、存储和贡献点语义。这样既满足全量插件化，又不强制把十万行 React 页面重写成纯 HTML。

### 3.3 能力不新增通用代理

插件 iframe 永远拿不到 `window.api`。宿主 React（可信）按 manifest 权限调用既有强类型 API；Rust 只新增**插件管理类**通道，不新增 `plugin:invoke` 之类的通用转发。所有能力映射在宿主侧集中登记，越权返回结构化错误。

### 3.4 许可与分发

- 新仓库代码统一 `GPL-3.0-or-later`；复制自现有仓库的代码由版权所有者重新许可，写入 `NOTICE`。
- 第三方依赖/二进制（Rust crates、npm 包、EasyTier、JRE 等）保留各自许可证，生成 `THIRD_PARTY_LICENSES.md`，CI 做许可证清单检查。
- 市场只接受**免费**插件；必须声明 OSI 认可许可证与仓库地址；禁止 DRM、闭源二进制分发和付费墙。评审规则写入文档与审核清单。

---

## 4. 目标架构

### 4.1 仓库结构

```
HCMCL CE/
  package.json                 # launcher 根 + npm workspaces: packages/*, server
  src/                         # React 渲染层（沿用现有结构）
  src-tauri/                   # Rust 内核（沿用现有结构）
  packages/
    plugin-manifest/           # manifest zod schema、共享夹具、JSON Schema 生成
    plugin-sdk/                # 外部插件开发 SDK（window.hcm 类型与运行时）
    plugin-cli/                # init / validate / pack（生成 .hcmplug）
  server/                      # Fastify 服务端 + Astro 站点（见 4.10）
  docs/                        # 架构、插件开发、审核、许可等 Markdown（Astro/Starlight 内容源）
  scripts/                     # 构建/打包/校验脚本（沿用现有脚本并加插件相关）
  .github/workflows/           # launcher.yml / server.yml / release.yml / license.yml
  LICENSE                      # GPL-3.0 全文
  NOTICE
  THIRD_PARTY_LICENSES.md
  README.md
```

父仓库 `Hunger Cat MineCraft Launcher/.gitignore` 追加一行 `/HCMCL CE/`，避免嵌套仓库污染现有工程。

### 4.2 插件包与 manifest

插件包为 `.hcmplug`（ZIP，根目录必须有 `plugin.json`）：

```
plugin.json
dist/                 # 入口 HTML/JS/CSS/静态资源
locales/zh-CN.json    # 可选；缺省回落 en
README.md
LICENSE
```

`plugin.json`（`schemaVersion: 1`）：

```json
{
  "schemaVersion": 1,
  "id": "org.example.hello",
  "name": "Hello",
  "version": "1.0.0",
  "apiVersion": 1,
  "description": "Example plugin",
  "author": { "name": "Example", "url": "https://example.org" },
  "license": "GPL-3.0-or-later",
  "repository": "https://github.com/example/hello",
  "engines": { "launcher": ">=0.1.0" },
  "entry": { "type": "web", "page": "dist/index.html" },
  "contributes": {
    "pages": [
      { "id": "hello", "titleKey": "page.title", "icon": "cube", "order": 50, "entry": "dist/index.html" }
    ],
    "settings": [
      {
        "id": "hello.settings",
        "titleKey": "settings.title",
        "schema": [
          { "key": "greeting", "type": "string", "default": "hi", "control": "text" }
        ]
      }
    ],
    "commands": [
      { "id": "hello.open", "titleKey": "command.open", "capability": "ui.toast", "args": { "message": "hello" } }
    ]
  },
  "permissions": ["storage:own", "ui:toast"],
  "network": { "origins": [] }
}
```

校验规则：

- `id` 反域名、`[a-z0-9.-]{3,128}`；`version` 严格 semver；`apiVersion` 必须等于 1；`engines.launcher` 用 semver 校验。
- 入口路径必须是包内相对路径，禁止绝对路径、`..`、符号链接、加密 ZIP、超过 20 MiB 的包与超过 2000 个条目。
- `contributes.*.id` 在插件内唯一；页面 `order` 用于排序；`titleKey` 必须能在 `locales` 或内置回退中找到。
- 权限、网络源与 manifest 一起参与安装同意；更新新增权限必须重新同意。

### 4.3 贡献点

| 贡献点 | 用途 | CE 0.1 |
| --- | --- | --- |
| `pages` | 侧栏导航 + 页面路由 + 独立 iframe/组件 | 是 |
| `home` | 替换「启动游戏」首屏（含自定义主页） | 是 |
| `settings` | 设置页分区与自动控件 | 是 |
| `commands` | 命令面板 / 工具栏动作 | 是 |
| `themes` | 主题 token 覆盖 | 是 |
| `account-providers` / `resource-providers` | 第三方账号/资源源 | 0.2 |
| `background-services` | 常驻后台任务 | 0.2 |

### 4.4 能力与权限

宿主在 `src/renderer/src/plugins/capabilities.ts` 集中登记「权限 → 既有 API 方法」映射；Rust 不参与语义判断，只执行既有强类型通道。

| 权限 | 映射到既有能力 | 风险级别 |
| --- | --- | --- |
| `accounts:read` | `accounts.list` / 选中账号快照 | 中 |
| `accounts:write` | 账号添加/删除/导入/选择 | 高 |
| `versions:read` | `installed.list/get`、版本目录读取 | 低 |
| `versions:install` | `download.install`、`versions.createVanilla` | 高 |
| `versions:launch` | `runtime.launch/stop` | 高 |
| `instances:manage` | 实例隔离、mods/config/saves 管理 | 高 |
| `resources:search` | Modrinth/资源搜索与详情 | 低 |
| `modpack:import` / `modpack:export` | 整合包导入导出 | 高 |
| `files:gameDir` | 打开/读取当前游戏目录 | 高 |
| `files:pick` | 用户手势下调用系统文件选择器 | 高 |
| `net:origins:<origin>` | 仅声明过的 HTTPS 源（iframe CSP 放行） | 中 |
| `storage:own` | 插件私有 JSON 存储 | 低 |
| `storage:secret` | 插件私有系统秘密（keyring，单独同意） | 高 |
| `plugins:manage` | 仅插件管理器 | 最高（不授予外部插件） |
| `ui:toast` / `ui:openExternal` | 宿主提示条 / 仅 HTTPS 外链 | 低 |
| `system:read` | 平台、内存、启动器版本 | 低 |

规则：

- 权限名是稳定枚举；未声明调用直接拒绝并记录审计。
- `files:*`、`versions:launch`、`storage:secret` 安装时必须单独勾选，默认关闭。
- 设置页/插件管理器使用的 `settings:read/write` 属于 `hcmcl.settings` 受保护内置插件，不授予市场插件。
- 插件网络只允许 iframe 内直接 `fetch` 到 manifest 声明的 HTTPS 源（CSP `connect-src`），v1 不提供宿主 HTTP 代理，避免 SSRF。

### 4.5 沙箱与消息协议

- iframe：`sandbox="allow-scripts"`，无 `allow-same-origin`、`allow-popups`、`allow-top-navigation`、`allow-forms`。
- 文档注入：复用 `src/shared/srcdoc.ts` 的注入点规则，注入 CSP、基础样式与 `window.hcm` SDK。
- 资源协议：
  - Windows：`http://<plugin-id>.hcmplug.localhost/<path>`；
  - macOS/Linux：`hcmplug://<plugin-id>/<path>`；
  - Rust 注册异步协议，校验 plugin id、活动版本、相对路径与大小上限；响应头带 CSP，禁止目录穿越与跨插件访问。
- 消息：
  - 插件 → 宿主：`ready`、`call`（`{ requestId, capability, args }`）、`log`、`resize`、`navigate`（仅申请切换已注册页面）；
  - 宿主 → 插件：`init`（主题、语言、账号/版本只读快照、插件设置）、`update`、`permission`、`toast`、`event`、`dispose`。
  - 校验 `event.source === frame.contentWindow`、帧票据、`requestId` 单调、参数 JSON ≤ 1 MiB、每帧并发 ≤ 8、调用超时 15s。
  - 复刻 `homepage/protocol.rs` 的一次性帧票据与代际（generation）校验，旧帧不能改绑新插件。

### 4.6 插件生命周期与存储

目录：

```
<app data>/plugins/
  registry.json                    # { schemaVersion, plugins: [{id, version, enabled, installedAt, source}] }
  <id>/<version>/plugin.json       # 解包后的插件
  <id>/<version>/dist/...
  data/<id>.json                   # 插件私有 JSON（配额 512 KiB）
  .staging/                        # 下载/解包临时区，启动时清理
  .trash/                          # 卸载待清理
```

- 安装：下载/选择 → SHA-256 与大小校验 → ZIP 安全解包到 staging → manifest 校验 → 权限同意 → 原子 rename 到版本目录 → 更新 registry。
- 启用/禁用：只改 registry；禁用后其贡献从导航/路由/设置中移除。
- 更新：保留旧版本目录用于回滚；新增权限时强制重新同意；失败自动回滚。
- 卸载：删除版本目录与 registry 项；询问是否保留 `data/<id>.json`。
- 启动：只读取 registry 与 manifest；插件资源按需加载，不阻塞首屏；损坏插件进入 `_safe-mode` 并标记 `blocked`。

### 4.7 前端外壳改造

新增：

```
src/renderer/src/plugins/
  types.ts              # PluginManifest / Contribution / Permission
  registry.tsx          # 内置插件注册 + 外部插件注册表合并
  provider.tsx          # PluginProvider：安装态、启用态、权限、市场状态
  outlet.tsx            # 页面出口：builtin 组件或 sandbox frame
  sandbox.tsx           # iframe 宿主、票据、CSP、SDK 注入
  bridge.ts             # postMessage 协议与能力分发
  capabilities.ts       # 权限 → window.api 映射
  consent.tsx           # 权限同意弹窗
  manager/PluginManagerPage.tsx
  manager/PluginMarketPage.tsx
  manager/PluginSafeModePage.tsx
```

改造：

- `Sidebar.tsx`：删除硬编码 `NAV`/`PageId`；导航来自 `registry.pages()`，内核固定入口只有 `_plugins`（插件管理）与 `_safe-mode`。
- `router.tsx`：删除页面 `switch`；`PluginOutlet` 按页面 id 查找贡献；`HomeRoute` 改为 `registry.home()` 选择最高优先级 `home` 贡献，缺省显示「无可用主页插件」恢复页。
- `App.tsx`：把现有功能页的弹窗/状态（实例管理、资源预设、AI/联机开关）改为由插件页贡献的 `onManage`/`navigate` 上下文提供；内核只保留协议、公告、更新、安全提示等全局弹窗。
- `SettingsPage`：迁入 `hcmcl.settings` 插件，但保留 `protected: true`；插件设置贡献由该页统一渲染。
- `PageId` 改为 `string`；所有 `navigate('home')` 等调用改为 `registry.defaultPageId()` 或显式页面 id。
- i18n：内核保留 `nav.*` 兜底；插件 `locales/*.json` 按当前 locale 合并，缺省回落 zh-CN。
- 设置项：插件设置使用与 `SETTINGS_DEFS.ui` 相同的 `control` 描述；内核提供统一的控件渲染器。

### 4.8 内置插件迁移清单

| 插件 id | 迁移内容 | 主要权限 | 备注 |
| --- | --- | --- | --- |
| `hcmcl.home` | `HomePage`、启动面板、Java 提示、运行状态 | `accounts:read`、`versions:read`、`versions:launch`、`system:read` | 首屏默认 |
| `hcmcl.homepage` | `HomepagePage`、自定义主页选择/市场 | `versions:read`、`net:origins` | `home` 贡献可替换 `hcmcl.home` |
| `hcmcl.resources` | `ResourceDownloadPage`、`VersionsPage`、`ExportPage` | `resources:search`、`versions:install`、`mods:install`、`modpack:*` | |
| `hcmcl.instances` | `InstancesPage`、`InstanceManagePage`、Modrinth/官方导入弹窗 | `instances:manage`、`versions:*`、`files:gameDir` | 含 0.8.3 新导入功能 |
| `hcmcl.accounts` | `AccountsPage`、`AccountImportView` | `accounts:*` | |
| `hcmcl.downloads` | `DownloadsPage` | `versions:read` | |
| `hcmcl.settings` | `SettingsPage`、设置自动渲染 | `settings:*`、`plugins:read` | `protected: true` |
| `hcmcl.multiplayer` | `MultiplayerPage` 与联机设置 | 既有联机能力 | 实验性开关保留 |
| `hcmcl.ai-chat` | `AiChatPage` | 既有 AI 能力 | 实验性开关保留 |
| `hcmcl.feedback` | `FeedbackPage` | `net:origins:<CE server>` | |
| `hcmcl.about` | `AboutPage` | `system:read` | |
| `hcmcl.plugin-market` | 新市场页（也可由内核 `_plugins` 内嵌） | `plugins:market` | 不授予外部插件 |

迁移方式：每个插件目录包含 `plugin.tsx`（`BuiltinPlugin` 定义）、`plugin.json`（与外部格式一致）、`locales/` 与页面组件；全部在 `src/renderer/src/builtin-plugins/index.ts` 显式注册。内核不得反向 import 具体页面。

### 4.9 Rust 插件宿主

新增：

```
src-tauri/src/plugins.rs
src-tauri/src/plugins/manifest.rs     # 解析与校验，错误结构化
src-tauri/src/plugins/registry.rs     # registry.json 原子读写、启用/禁用
src-tauri/src/plugins/archive.rs      # ZIP 安全解包、大小/条目/符号链接校验
src-tauri/src/plugins/assets.rs       # hcmplug 协议响应、路径校验、CSP
src-tauri/src/plugins/store.rs        # 插件私有 JSON 与秘密
src-tauri/src/plugins/market.rs       # 固定 CE 市场端点、下载、哈希校验
src-tauri/src/plugins/commands.rs     # IPC 参数校验与分发
```

新增通道（同时写入 `src/tauri/types.ts` 的 `launcherCallChannels`，并更新 `lib.rs` 计数测试）：

```
plugins:list
plugins:read
plugins:installFile
plugins:installMarket
plugins:remove
plugins:setEnabled
plugins:storeGet
plugins:storeSet
plugins:storeRemove
plugins:marketList
plugins:marketDetail
plugins:marketUpdates
```

事件复用现有 `launcher:event`，payload `{ channel: "plugins:progress" | "plugins:changed", payload }`；不新增通用发送通道。

初始化：在 `lib.rs` 的 `setup` 中调用 `plugins::init(app)`；注册 `hcmplug` 异步协议；启动时清理 `.staging` 与 `.trash`；插件损坏不影响主窗口启动。

### 4.10 服务端（server/）

技术栈：Node 22 + TypeScript + Fastify 5 + Drizzle ORM + better-sqlite3（默认 SQLite，可切 Postgres）+ 本地磁盘/S3 兼容存储；Astro + Starlight 构建站点；Vitest 测试。

目录：

```
server/
  package.json
  src/
    index.ts                 # Fastify 启动、静态站点、优雅关闭
    env.ts                   # 环境变量校验
    db/{schema.ts,migrate.ts,client.ts}
    auth/github.ts           # OAuth 2.0 授权码流程、会话
    routes/{auth,market,developer,admin,launcher,web}.ts
    services/{artifacts,manifest,review,github,rate-limit}.ts
    plugins/validate.ts      # 复用 packages/plugin-manifest 校验
  web/                       # Astro + Starlight（介绍页、市场、开发者后台、文档）
  public/
  Dockerfile
  docker-compose.yml
```

数据库表：

- `users(id, github_id, login, avatar_url, created_at)`
- `sessions(id, user_id, expires_at)`
- `plugins(id, owner_id, name, summary, description_md, license, repository, homepage, tags_json, status, created_at, updated_at)`
- `plugin_versions(id, plugin_id, version, manifest_json, artifact_path, sha256, size, status, review_notes, submitted_at, published_at, downloads)`
- `plugin_reviews(id, version_id, reviewer_id, decision, notes, created_at)`
- `audit_log(id, actor_id, action, target, detail_json, created_at)`
- `plugin_reports(id, plugin_id, reporter_id, reason, status, created_at)`

市场 API（`/api/v1`）：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/market/plugins?query=&tag=&sort=&page=` | 已发布插件列表 |
| GET | `/market/plugins/:id` | 详情、README、截图、版本 |
| GET | `/market/plugins/:id/versions/:version/download` | 302 到签名地址或流式下载 |
| GET | `/market/updates?ids=<id@version,...>` | 启动器检查更新 |
| GET | `/meta` | 市场开关、协议、最低启动器版本 |
| GET | `/auth/github` → `/auth/github/callback` | GitHub OAuth |
| POST | `/auth/logout` | 退出 |
| GET | `/me` | 当前开发者 |
| POST | `/developer/plugins` | 创建插件草稿 |
| POST | `/developer/plugins/:id/versions` | 上传 `.hcmplug` |
| POST | `/developer/plugins/:id/versions/:version/submit` | 提交审核 |
| GET | `/developer/plugins` | 我的插件 |
| GET | `/admin/reviews` / `POST /admin/reviews/:id` | 审核队列与通过/拒绝 |
| POST | `/admin/plugins/:id/takedown` | 下架 |

上传校验：manifest schema、id/version 一致、许可证与仓库必填、ZIP 安全、SHA-256、大小上限、危险模式扫描；人工审核后再发布。

站点（Astro）：

- `/`：介绍页（功能、截图、下载、插件生态入口、GPL 声明）。
- `/plugins`：市场列表/搜索/标签。
- `/plugins/:id`：详情、截图、README、版本、许可证、仓库链接、安装说明。
- `/developers`：开发者后台（GitHub 登录）。
- `/admin`：审核后台（`CE_ADMIN_GITHUB_IDS` 白名单）。
- `/docs`：插件开发文档（见 4.11）。

部署：`Dockerfile` + `docker-compose.yml`（app + 数据卷）；环境变量 `CE_BASE_URL`、`CE_SESSION_SECRET`、`CE_GITHUB_CLIENT_ID`、`CE_GITHUB_CLIENT_SECRET`、`CE_ADMIN_GITHUB_IDS`、`CE_ARTIFACT_DIR`、`CE_DATABASE_URL`、`CE_S3_*`（可选）。

### 4.11 文档站（/docs）

内容源 `docs/`，Astro Starlight 构建：

- `docs/index.md`：什么是 HCMCL CE、插件哲学、与 HCMCL 的关系。
- `docs/getting-started.md`：插件最小示例、目录结构、`plugin.json`。
- `docs/manifest.md`：完整 manifest 字段与校验规则。
- `docs/sdk.md`：`window.hcm` API（init/theme/i18n/storage/capabilities/events）。
- `docs/permissions.md`：权限表、同意流程、更新权限差异。
- `docs/sandbox.md`：iframe/CSP/资源协议/消息协议与安全边界。
- `docs/ui-guidelines.md`：主题 token、响应式、无障碍。
- `docs/testing.md`：本地安装、调试、日志、`hcmcl-plugin validate`。
- `docs/publishing.md`：打包、上传、审核、版本发布。
- `docs/review-policy.md`：审核清单、禁止行为、许可证要求。
- `docs/api.md`：市场 API 与 OpenAPI。
- `docs/licensing.md`：GPL-3.0 与第三方许可、插件许可建议。
- `docs/faq.md`。

### 4.12 品牌与配置

- `package.json`：`name: "hcmcl-ce"`，`version: "0.1.0-dev1"`，`license: "GPL-3.0-or-later"`。
- `src-tauri/tauri.conf.json`：`productName: "HCMCL CE"`，`identifier: "top.johnnyblog.hcmcl.ce"`，窗口标题同步。
- `src-tauri/Cargo.toml`：`name = "hcmcl-ce"`，版本 `0.1.0-dev1`。
- 服务端基地址：新增 `CE_SERVER_BASE` 构建环境变量（默认 `https://ce.example.invalid`），替换 `services.rs` 中硬编码 `SERVER_BASE`；设置页仍允许 `serverUrl` 覆盖。
- 更新源、公告、资源市场均指向 CE 服务端；旧 HCMCL 服务不受影响。
- 数据目录随 identifier 变化，CE 首版不自动迁移 HCMCL 数据；设置页提供「从 HCMCL 导入账号/设置」作为后续插件。

---

## 5. 实施阶段

### M0 仓库、许可与基线

1. 父仓库 `.gitignore` 追加 `/HCMCL CE/`。
2. 复制基线到 `HCMCL CE/`：`src/`、`src-tauri/`、`scripts/`、`resources/`、`docs/`、`assets/`、根配置文件；排除 `.git`、`node_modules`、`target`、`out`、`release(s)`、`.local`、`HCMCL_old`、`HCMCL PE`、`HungerCat MineCraft Launcher Lite`、`generated-images`、旧 `server/`。
3. 写入 `LICENSE`（GPL-3.0 全文）、`NOTICE`、`THIRD_PARTY_LICENSES.md`、新的 `README.md`、`.gitignore`。
4. 执行 4.12 品牌与版本改造；删除 Store/MSIX 相关 workflow 与文档引用。
5. `git init -b main`、首次提交；`gh repo create JOHNNY-beep456/HCMCL-CE --public --source . --remote origin --push`。

验收：`npm ci`、`npm run typecheck`、`npm run build:tauri:web` 通过；`git remote -v` 指向新仓库；GitHub 仓库可见且许可证识别为 GPL-3.0。

### M1 插件契约、宿主与安全边界

1. `packages/plugin-manifest`：zod schema、JSON Schema 生成、共享合法/非法夹具。
2. `packages/plugin-sdk`：`window.hcm` 类型、消息协议、能力客户端。
3. Rust `plugins/` 模块与 12 个通道；`hcmplug` 协议；ZIP 安全解包；registry；插件存储。
4. 前端 `plugins/provider`、`capabilities`、`consent`。
5. 测试：manifest 边界、ZIP 穿越/符号链接/加密条目、权限拒绝、票据重放、资源跨插件访问。

验收：`cargo test --lib plugins` 通过；伪造仓库夹具可安装/启用/禁用/卸载；未声明权限调用被拒绝；`cargo test --lib channels_are_exact_and_separated` 更新后通过。

### M2 外壳插件化与内置插件迁移

1. 重写 `Sidebar.tsx`、`router.tsx`、`App.tsx` 的导航/页面装配；新增 `PluginOutlet`。
2. 建立 `src/renderer/src/builtin-plugins/`，按 4.8 逐项迁移；删除内核中的页面 import 与 `PageId` 联合类型。
3. 设置宿主接入插件设置贡献；`hcmcl.settings` 标记 `protected`。
4. 首页插件优先级、无主页回退页、安全模式。
5. 逐页功能对照：启动、账号、实例、资源、下载、整合包、联机、AI、反馈、关于。

验收：内核不再 import 任何功能页面；全部页面由 registry 生成；禁用任一非保护插件后对应导航与页面消失且应用不崩；启用后恢复；`npm run typecheck` 与三平台 `tauri build` 通过。

### M3 插件管理与市场客户端

1. `_plugins` 页面：已安装列表、启用/禁用、卸载、更新、权限查看、安装本地 `.hcmplug`。
2. `_safe-mode`：启动失败插件列表、禁用并重启、导出诊断。
3. 市场客户端 Rust `market.rs` + 前端市场页：列表/详情/安装/更新/权限差异同意。
4. 下载完整性：大小上限、SHA-256、manifest id/version 一致性、原子安装与回滚。
5. 测试：固定 HTTP 夹具市场、断点/取消、哈希不符、权限升级拒绝。

验收：本地夹具市场完成「浏览 → 安装 → 启用 → 调用能力 → 更新 → 卸载」闭环；市场不可达时已安装插件正常工作。

### M4 服务端核心与审核流

1. `server/` 脚手架、Drizzle schema、迁移、环境校验。
2. GitHub OAuth、会话、开发者/管理员鉴权。
3. 插件创建、上传、ZIP/manifest 校验、哈希存储、提交审核。
4. 审核队列、通过与拒绝、下架、审计日志。
5. 市场读取 API、更新检查 API、下载重定向/流式。
6. Vitest + Fastify inject 测试；本地 `docker compose up` 可跑。

验收：`npm test --workspace server` 通过；完整走通「GitHub 登录 → 创建插件 → 上传 → 提交 → 审核通过 → 启动器市场可见 → 下载安装」。

### M5 站点与文档

1. Astro + Starlight 项目：介绍页、市场页、插件详情、开发者后台、审核后台。
2. 4.11 全部文档页面与截图占位。
3. `packages/plugin-cli`：`init` / `validate` / `pack`，与文档示例一致。
4. 站点构建产物由 Fastify 静态托管；SEO/OG/响应式与无障碍基础检查。

验收：`npm run build --workspace server` 产出站点与文档；`/docs` 内所有示例 manifest 能通过 `hcmcl-plugin validate`；移动端布局可用。

### M6 发布、CI 与社区文件

1. `.github/workflows/launcher.yml`：typecheck、Rust 测试、三平台打包。
2. `.github/workflows/server.yml`：typecheck、测试、站点构建、Docker 镜像。
3. `release.yml`：`v*` 标签生成草稿 Release。
4. `license.yml`：Rust/npm 许可证清单校验。
5. `CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`docs/review-policy.md`、issue/PR 模板、`CODEOWNERS`。
6. 版本 `0.1.0-dev1` 出包、校验和、发布说明。

验收：三平台安装包与校验和产出；服务端镜像可启动；许可证检查通过；文档与 README 链接完整。

---

## 6. 验收与验证矩阵

| 范围 | 命令/方法 | 通过标准 |
| --- | --- | --- |
| Rust 插件宿主 | `cargo test --lib plugins` | manifest、ZIP、权限、票据、资源协议用例全过 |
| Rust 通道 | `cargo test --lib channels_are_exact_and_separated` | 白名单计数与新通道一致 |
| 前端类型 | `npm run typecheck` | 0 错误 |
| 前端单元 | `npm run test:unit`（新增 Vitest） | registry、权限映射、条件求值、i18n 合并全过 |
| 前端构建 | `npm run build:tauri:web` | 成功 |
| 三平台打包 | `npx tauri build --target …` | 三平台产物可安装启动 |
| 服务端 | `npm test --workspace server` | API/审核/上传用例全过 |
| 站点/文档 | `npm run build --workspace server` | 静态产物生成，文档链接检查通过 |
| 安全 | 手工与自动用例 | 未授权能力、跨插件资源、票据重放、ZIP 穿越全部拒绝 |
| 许可证 | `license.yml` | 无未声明许可证；GPL/NOTICE 完整 |
| 端到端 | 夹具市场 + 本地 `.hcmplug` | 安装→启用→调用→更新→卸载闭环 |

功能对照清单（必须逐项勾选）：启动游戏、实例管理、版本安装、账号登录/导入、资源下载、整合包导入导出、下载进度、设置、联机、AI 对话、反馈、关于、自定义主页。

---

## 7. 风险与缓解

| 风险 | 缓解 |
| --- | --- |
| 一次性全量插件化导致回归 | 先建立契约与适配层；逐页迁移并保留功能对照清单；内置插件可一键禁用回退；安全模式可禁用问题插件 |
| 沙箱逃逸或权限提升 | 无 `allow-same-origin`、无通用 invoke、逐项权限、安装同意、运行时探针、资源协议按插件隔离 |
| 插件生态质量参差 | 市场人工审核 + 自动扫描；权限最小化；下架与举报机制；审核清单公开 |
| 性能与启动变慢 | manifest 预读、页面/资源懒加载、每插件资源配额、禁用插件不加载 |
| GPL 与第三方许可冲突 | NOTICE + 第三方清单 + CI 检查；市场要求声明许可证；复制代码仅限版权所有者 |
| 服务端被滥用 | 上传大小/速率限制、GitHub 身份、审核队列、审计日志、可选 S3 签名下载 |
| 与主仓库漂移 | CE 为独立仓库；主仓库只加一行 ignore，不共享代码；安全修复按需回移 |

---

## 8. 假设与待定

- 服务器域名未定，首版用 `CE_SERVER_BASE` 环境变量与 `https://ce.example.invalid` 占位；部署时替换。
- GitHub 仓库创建使用当前已登录账号 `JOHNNY-beep456`，仓库名 `HCMCL-CE`，公开；如要换组织需在 M0 前说明。
- 现有代码版权归项目所有者，可在 CE 以 `GPL-3.0-or-later` 重新发布；第三方资源保留原许可证。
- 市场只做免费插件，不做付费、订阅或 DRM。
- CE 首版不自动迁移旧 HCMCL 数据；如需迁移，作为后续内置插件。
- Android 不在 CE 0.1 交付范围，但插件契约、沙箱与资源协议必须保持可移植。
- 旧 PHP `server/` 继续服务旧版 HCMCL，不进入 CE 仓库。
