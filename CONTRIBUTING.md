# 贡献指南

感谢参与 HCMCL CE。项目以 **GPL-3.0-or-later** 开源，核心理念是「一切皆插件」。

## 开发

```bash
npm ci
npm run typecheck
npm run build:tauri:web
npm test --workspace @hcmcl/ce-server
cargo test --manifest-path src-tauri/Cargo.toml --lib plugins
```

## 代码约定

- 内核不得直接 import 功能页面；页面只能通过 `src/renderer/src/builtin-plugins/` 注册。
- 插件 iframe 永远拿不到 `window.api`；新增能力必须走 `plugins/capabilities.ts` 的权限映射。
- 新增 IPC 通道必须同时更新 `src/tauri/types.ts` 与通道计数测试。
- 注释与界面文案用中文；i18n 需覆盖 zh-CN / zh-TW / en。
- 不提交密钥、真实账号、真实启动器数据库或构建缓存。

## 提交

- 一个提交只做一件事，说明「为什么」而不只是「改了什么」。
- 新依赖需同步 `THIRD_PARTY_LICENSES.md`。
- PR 请附验证命令与未验证边界，不要用「编译通过」代替真实运行验收。

## 插件

插件开发文档见 `server/web/src/pages/docs` 与 `docs/plugin-development.md`。
市场审核规则见 `docs/review-policy.md`。
