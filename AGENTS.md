# AGENTS.md

本仓库是 **HCMCL CE**：基于 HCMCL 的社区版，核心理念是「一切皆插件」。
以下规则面向在本仓库工作的 AI / 协作者。

## 0. 基本事实

| 项 | 值 |
| --- | --- |
| 技术栈 | Tauri v2 + Rust + React/TypeScript；服务端 PHP 8.1+ + `data.json`（并入 HCMCL） |
| 当前版本 | 以 `package.json` 为准：`0.1.0-dev1` |
| 许可证 | GPL-3.0-or-later，见 `LICENSE` / `NOTICE` |
| 插件模型 | 隔离 HTML/JS（sandbox iframe）+ `window.hcm` 能力桥 |
| 服务端 | 已合并进 HCMCL 原服务端：`server/ce/` 模块 + `server/pages/` 页面（由 `server/index.php` 前端控制器分发）；审核在 `server/admin/`（`/admin`）；投稿页 `/submit` 可直接投稿插件（`api.php?action=ce_submit`） |
| 开发者身份 | **一律邮箱验证码，不接入 GitHub 等第三方登录**：`POST /api/v1/auth/email` 登录，验证码经原站 `api.php?action=email_send_code`（`purpose=login`）发送；`ce.users` 每行是 `{ id, login(打码邮箱), display_name, email }` |
| 服务端配置 | 写入父仓库 `server/config.php` 的 `HC_CE_*` 常量；**不使用 `.env`**；数据在 `server/data.json` 的 `ce` 字段 |
| 首版平台 | Windows / macOS / Linux；Android 延后到 CE 0.2 |

```bash
npm ci
npm run dev:tauri
npm run typecheck
npm run build:tauri:web
```

## 1. 硬性纪律

1. **插件永远拿不到 `window.api`**。市场插件只能通过 `window.hcm` → 宿主 `capabilities.ts`
   → 既有强类型 API。不得新增 `plugin:invoke` 之类的通用转发通道。
2. **权限逐项声明、逐项同意**。未在 manifest 声明的能力调用必须拒绝，并记录审计。
3. **内核不得 import 具体功能页面**。页面只能通过 `builtin-plugins/` 注册表进入导航与路由。
4. **插件资源按插件隔离**。`hcmplug://` 协议必须校验 plugin id、活动版本与相对路径；
   禁止目录穿越、跨插件读取与符号链接。
5. **服务端不信任上传内容**。`.hcmplug` 必须做 ZIP 安全解包、manifest 校验、大小限制、
   SHA-256 与危险模式扫描；审核通过前不得进入市场。
6. **许可证**：新文件使用 GPL-3.0-or-later；不得复制与 GPL 不兼容的第三方代码。
   第三方依赖变化时更新 `THIRD_PARTY_LICENSES.md`。
7. **不谎称已验证**。未实机运行的安装、沙箱、市场与三平台产物必须写明「未验证」。
8. 注释与界面文案用中文；i18n 三语（zh-CN / zh-TW / en）必须齐全。
9. 只改必要范围，不擅自 `git commit` / `push`，除非用户明确要求。
10. **导航文案必须走 i18n**：内置插件的 manifest 名称是源码里的中文常量，界面显示要用页面
    `titleKey`；缺键时 `t()` 会原样返回键名（如 `nav.pluginMarket`），改文案后跑
    `npm run test:i18n` 确认没有悬空引用。

## 2. 插件安全红线

- iframe 固定 `sandbox="allow-scripts"`，不加 `allow-same-origin` / `allow-popups` /
  `allow-top-navigation` / `allow-forms`。
- CSP 默认 `connect-src 'none'`；只放行 manifest `network.origins` 中声明的 HTTPS 源。
- 消息必须校验 `event.source === frame.contentWindow`、一次性帧票据、请求代际与大小上限。
- 安装更新时若新增权限，必须重新弹出同意；`files:*`、`versions:launch`、`storage:secret`
  默认关闭。
- 插件存储按 id 隔离，单插件 JSON 配额 512 KiB；秘密走系统 keyring，进入独立服务名。

## 3. 版本号

CE 使用 `0.1.0-devN`。改版本时同步：

- `package.json` 的 `version`
- `package-lock.json` 的 `version` 与 `packages[""].version`
- `src-tauri/tauri.conf.json` 的 `version`（Android `versionCode` 仅在出 Android 包时改）
- `src-tauri/Cargo.toml` 的包版本
- `src-tauri/Cargo.lock` 内 `hcmcl-ce` 的版本

## 4. 验证

- Rust：`cargo test --lib plugins`、`cargo test --lib channels_are_exact_and_separated`
- 前端：`npm run typecheck`、`npm run build:tauri:web`、`npm run test:i18n`
- 侧栏排序：本地键 `hcmcl.ce.navOrder`（页面 id 数组），由 `Sidebar.tsx` 的
  `usePluginNav` 统一应用；侧栏、顶部导航与 Win10 桌面必须共用这一份顺序。
- 服务端：不在本仓库；改动 HCMCL 的 `server/ce/` 与 `server/pages/` 时在父仓库根执行
  `php -l`，并检查首页 CE 区块、`/plugins`、`/docs`、`/developers`、`/submit` 的
  「投稿 CE 插件」、`/api/v1` 与 `/admin` 的「CE 插件审核」标签页
- 安全：未授权能力、跨插件资源、票据重放、ZIP 穿越用例必须全过
- 构建成功不等于真实安装、沙箱或市场端到端已验证
