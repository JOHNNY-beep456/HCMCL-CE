# 更新日志

## 0.1.0-dev1（插件平台基线）

HCMCL CE 的首个开发版，目标是把 HCMCL 改造成「一切皆插件」的社区版，并建立独立的插件市场与文档站。

### 新增
- 独立仓库与 GPL-3.0-or-later 许可。
- 插件契约：`plugin.json`、贡献点（页面 / 主页 / 设置 / 命令 / 主题）、权限模型。
- Rust 插件宿主：安装、校验、启用/禁用、卸载、插件私有存储、`hcmplug://` 资源协议。
- 隔离 HTML/JS 插件运行时：sandbox iframe + `window.hcm` 能力桥。
- 全部内置功能迁移为内置插件包。
- TypeScript 服务端：GitHub OAuth、插件上传与审核、市场 API。
- Astro 介绍页、插件市场、开发者后台与插件开发文档。
- 插件 CLI：`init` / `validate` / `pack`。

### 边界
- 首版支持 Windows / macOS / Linux；Android 延后。
- 市场只接受免费、声明 OSI 许可证的插件。
- 未自动迁移旧 HCMCL 数据。
