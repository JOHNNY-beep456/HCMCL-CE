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
- **独立服务端**：`server/` 提供插件市场、开发者后台、审核流、介绍页与插件开发文档。

## 快速开始

```bash
npm ci
npm run dev:tauri          # 开发模式
npm run typecheck          # 类型检查
npm run build:tauri:web    # 前端构建
npm run build:tauri        # 完整打包
```

服务端：

```bash
npm install --workspace server
npm run dev --workspace server
npm run test --workspace server
```

## 仓库结构

```
src/                  React 渲染层（插件宿主、外壳、内置插件）
src-tauri/            Rust 内核（Tauri、插件宿主、下载/启动原语）
packages/plugin-*     插件 SDK、manifest、CLI
server/               CE TypeScript 服务端与 Astro 站点
docs/                 架构、插件开发、审核、部署与许可文档
```

> **服务端位置**：CE 服务端固定在本仓库内的 `server/`（即 `HCMCL CE/server`），
> 与父项目旧的 PHP `server/` 无关。宝塔部署见
> [`docs/baota-deployment.md`](./docs/baota-deployment.md)。

## 文档

- [插件开发文档](docs/plugin-development.md)
- [插件平台设计](docs/PLUGIN_PLATFORM.md)
- [审核规则](docs/review-policy.md)
- [服务端宝塔部署文档](docs/baota-deployment.md)
- 服务端内置 `/docs` 站点提供 manifest、SDK、权限、沙箱、发布与市场 API 文档。

## 许可证

本项目以 **GPL-3.0-or-later** 发布，见 [LICENSE](./LICENSE)。
来自上游 HCMCL 的代码由版权所有者重新许可；第三方依赖与资源保留各自许可证，
见 [NOTICE](./NOTICE) 与 [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md)。

## 状态

`0.1.0-dev1`：插件平台内核、服务端与文档站的开发基线。Android 延后到 CE 0.2。
