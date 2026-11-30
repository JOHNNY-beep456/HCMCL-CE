# HCMCL CE

HCMCL CE（HungerCat MineCraft Launcher Community Edition）是基于
[HungerCat MineCraft Launcher](https://github.com/JOHNNY-beep456/HungerCat_MineCraft_Launcher)
的社区版启动器，核心理念是 **Everything is a plugin**。

- **插件优先**：导航、页面、设置项与工作流都由插件贡献生成；内核只保留启动、下载、存储、
  插件宿主与恢复能力。
- **隔离运行时**：市场插件运行在 `sandbox="allow-scripts"` 的 iframe 中，通过 `window.hcm`
  能力桥与宿主通信；不暴露 `window.api`、Node 或 Tauri。
- **内置功能也是插件**：账号、实例、资源、下载、设置、联机、AI 等以受签名保护的内置插件形式提供，
  可禁用、可替换。
- **可排序侧栏**：插件管理器里可上移 / 下移侧栏页面，顺序保存在本地（`hcmcl.ce.navOrder`），
  顶部导航与 Win10 桌面图标同步；插件市场展示作者、下载量与标签，并支持分页加载更多。
- **并入原服务端**：插件市场 API、开发者页面与审核后台已合并进 HCMCL 原 PHP 服务端：
  API 进入 `api.php`，页面由前端控制器 `index.php` 分发（`/plugins`、`/docs`、`/developers`），
  审核在 `/admin` 的「CE 插件审核」标签页；数据写入原 `server/data.json` 的 `ce` 字段。


## 快速开始

```bash
npm ci
npm run dev:tauri          # 开发模式
npm run typecheck          # 类型检查
npm run build:tauri:web    # 前端构建
npm run build:tauri        # 完整打包
```

服务端不再单独部署：它已合并进 HCMCL 原服务端（PHP 8.1+），配置写在
`server/config.php`（`HC_CE_*` 常量），不使用 `.env`；数据与原站共用 `server/data.json`。

- 插件市场页面：`https://hcmcl.johnnyblog.top/plugins`
- 发布插件（开发者身份一律用**邮箱验证码**，不接入 GitHub 等第三方登录）：
  - 投稿页：`https://hcmcl.johnnyblog.top/submit` →「投稿 CE 插件」，上传即送审；
  - 开发者后台：`https://hcmcl.johnnyblog.top/developers`，邮箱验证码登录后管理插件与版本；
  - 审核结果会邮件通知。
- 插件文档：`https://hcmcl.johnnyblog.top/docs`
- 市场 API：`https://hcmcl.johnnyblog.top/api/v1/...`
- 审核：`https://hcmcl.johnnyblog.top/admin` → 「CE 插件审核」
- 启动器默认服务端与 HCMCL 相同，也可在设置或构建时用 `CE_SERVER_BASE` 覆盖

## 仓库结构

```
src/                  React 渲染层（插件宿主、外壳、内置插件）
src-tauri/            Rust 内核（Tauri、插件宿主、下载/启动原语）
packages/plugin-*     插件 SDK、manifest、CLI
docs/                 架构、插件开发、审核、部署与许可文档
```

> **服务端位置**：CE 已合并进 HCMCL 原服务端，不再位于本仓库；模块为
> `server/ce/`、页面在 `server/pages/`（由 `server/index.php` 分发）、后台在 `server/admin/`，
> 数据在 `server/data.json` 的 `ce` 字段。路由：Apache 用
> `server/.htaccess`，**Nginx 用 `server/nginx-ce.conf`（线上为 Nginx，`.htaccess` 不生效）**。
> 部署说明见 [`docs/baota-deployment.md`](./docs/baota-deployment.md)。

## 文档

- [插件开发文档](docs/plugin-development.md)
- [插件平台设计](docs/PLUGIN_PLATFORM.md)
- [审核规则](docs/review-policy.md)
- [共用服务端部署文档](docs/baota-deployment.md)
- 共用站点的 `/docs` 提供 manifest、SDK、权限、沙箱、发布与市场 API 文档。

## 许可证

本项目以 **GPL-3.0-or-later** 发布，见 [LICENSE](./LICENSE)。
来自上游 HCMCL 的代码由版权所有者重新许可；第三方依赖与资源保留各自许可证，
见 [NOTICE](./NOTICE) 与 [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md)。

## 状态

`0.1.0-dev1`：插件平台内核与共用服务端文档站的开发基线。Android 延后到 CE 0.2。
