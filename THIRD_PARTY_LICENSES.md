# 第三方许可证清单

本文件列出随 HCMCL CE 分发或构建时使用的第三方组件。完整清单由 CI 的
`license.yml` 通过 `cargo-license` 与 `license-checker` 生成并校验。

## 运行期捆绑资源

| 组件 | 用途 | 许可证 | 说明 |
| --- | --- | --- | --- |
| EasyTier core / cli | 联机内核 | 上游许可证（见构建脚本与资源目录） | 不随仓库分发，构建时按架构现编 |
| Java 运行时（Temurin / Android JBR） | 游戏运行 | GPL-2.0 WITH Classpath Exception 等 | 下载安装，不在仓库内 |
| LWJGL / Pojav 图形库 | Android 图形桥 | BSD-3-Clause / LGPL 等 | 由运行时脚本安装 |

## Rust crates

由 `cargo-license` 生成。主要依赖：Tauri（MIT/Apache-2.0）、reqwest（MIT/Apache-2.0）、
serde（MIT/Apache-2.0）、tokio（MIT）、zip（MIT）、rusqlite（MIT）、image（MIT/Apache-2.0）等。

## npm 包

由 `license-checker` 生成。主要依赖：React（MIT）、Vite（MIT）、Fastify（MIT）、
Drizzle ORM（Apache-2.0）、Astro（MIT）等。

## 游戏资源与商标

Minecraft 客户端、资源与商标归 Mojang Synergies AB 所有。本项目不附带游戏本体，
启动器仅按用户账号下载官方允许分发的文件。

> 本清单为初始版本；新增依赖或捆绑资源时必须同步更新，并由 CI 检查。
