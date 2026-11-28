# 插件开发文档

HCMCL CE 的插件运行在隔离 iframe 中，通过 `window.hcm` 与宿主通信。本文档覆盖 manifest、权限、SDK、沙箱安全、测试与发布。

## 快速开始

```bash
npx @hcmcl/plugin-cli init hello
cd hello
npm run build
npx @hcmcl/plugin-cli validate
npx @hcmcl/plugin-cli pack
```

生成 `hello.hcmplug` 后，在启动器「插件 → 安装本地插件」中选择它。

## 最小插件

`plugin.json`：

```json
{
  "schemaVersion": 1,
  "id": "org.example.hello",
  "name": "Hello",
  "version": "1.0.0",
  "apiVersion": 1,
  "description": "Hello HCMCL CE",
  "author": { "name": "Example" },
  "license": "GPL-3.0-or-later",
  "entry": { "type": "web", "page": "dist/index.html" },
  "contributes": {
    "pages": [{ "id": "hello", "titleKey": "page.title", "icon": "cube", "order": 50, "entry": "dist/index.html" }]
  },
  "permissions": ["storage:own"]
}
```

`dist/index.html` 会在 `window.hcm` 注入后执行：

```html
<!doctype html>
<html>
  <body>
    <h1 id="title">Hello</h1>
    <script>
      const state = window.hcm.getState()
      document.getElementById('title').textContent = `Hello ${state.platform}`
      window.hcm.ready()
    </script>
  </body>
</html>
```

## 权限

| 权限 | 能力 |
| --- | --- |
| `accounts:read` | 读取账号名称、皮肤（不含令牌） |
| `accounts:write` | 添加/删除/切换账号 |
| `versions:read` | 读取已安装版本 |
| `versions:install` | 安装游戏版本 |
| `versions:launch` | 启动/停止游戏 |
| `instances:manage` | 管理实例与文件 |
| `resources:search` | 搜索 Modrinth 资源 |
| `modpack:import` / `modpack:export` | 整合包导入导出 |
| `files:gameDir` / `files:pick` | 游戏目录 / 文件选择器 |
| `storage:own` | 插件私有 JSON 存储 |
| `storage:secret` | 系统密钥存储 |
| `net:origins:<https origin>` | 允许访问的 HTTPS 源 |
| `ui:toast` / `ui:openExternal` | 宿主提示 / 打开 HTTPS 链接 |
| `system:read` | 平台、内存、启动器版本 |

高风险权限安装时必须逐项勾选；更新新增权限会要求重新确认。

## 沙箱

- iframe：`sandbox="allow-scripts"`，无 `allow-same-origin`、弹窗、顶层导航或表单。
- CSP：默认断网，只放行 manifest 声明的 HTTPS 源。
- 资源由 `hcmplug://<id>/...` 或 `http://hcmplug.localhost/<id>/...` 提供，HTML 自动注入 SDK。
- 插件无法访问 `window.api`、Node、Tauri 或其它插件的存储。

## 发布

1. GitHub 登录开发者后台；
2. 创建插件并填写许可证与仓库；
3. 上传 `.hcmplug`，提交审核；
4. 审核通过后出现在启动器市场。

市场只接受免费、声明 OSI 许可证的插件；禁止 DRM、闭源二进制与付费墙。

## 版本与兼容

- `apiVersion` 目前为 `1`；宿主升级时保持向后兼容。
- `engines.launcher` 使用 semver 范围。
- 插件 id 采用反域名格式，发布后不可更改。

## 安全边界

沙箱与权限只降低风险，不证明插件无害。安装前请阅读权限与仓库源码；发现恶意插件请举报，服务端支持下架。
