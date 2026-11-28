# HCMCL CE 服务端宝塔部署文档

本文把 HCMCL CE 服务端部署到 **宝塔面板（Baota / aaPanel）** 的 Linux 服务器。
适用版本：CE `0.1.0-dev1`，Node 22.5+，Nginx，SQLite。

> **目录边界（重要）**
>
> CE 服务端固定位于 **CE 仓库内的 `server/`**：
>
> ```
> /www/wwwroot/HCMCL-CE/              ← CE 仓库根
> /www/wwwroot/HCMCL-CE/server/       ← CE 服务端（本文部署目标）
> /www/wwwroot/HCMCL-CE/server/data/  ← 数据库与插件包
> ```
>
> 不要把 CE 服务端放到 `/www/wwwroot/server`，也不要混用父项目旧的 PHP `server/`。
> 旧 PHP 站点只服务旧版 HCMCL，与 CE 无关。

---

## 1. 前置条件

| 项 | 要求 |
| --- | --- |
| 面板 | 宝塔 9.x（或兼容版本），已安装 Nginx |
| 系统 | Debian 12 / Ubuntu 22.04+ / AlmaLinux 9 等 64 位 |
| Node | **22.5+**（使用 Node 内置 `node:sqlite`，低于 22.5 会启动失败） |
| 域名 | 已解析到服务器，例如 `ce.example.com` |
| 端口 | 公网只开放 80 / 443；8787 只监听本机 |
| 内存 | 建议 ≥ 1 GB（构建需要更多，可在本机构建后上传） |

---

## 2. 安装 Node 22 与 PM2

1. 宝塔 → 软件商店 → **Node.js 版本管理器** → 安装 **22.x LTS**。
2. 将命令行版本切换为 22.x：

```bash
node -v    # 必须 >= v22.5.0
npm -v
```

3. 安装 PM2：

```bash
npm install -g pm2
pm2 -v
```

> 如果 `node -v` 仍是旧版本，检查 `~/.bashrc` / `/etc/profile` 中的 PATH，或使用
> 宝塔 Node 管理器提供的“命令行版本”按钮。

---

## 3. 拉取 CE 仓库

推荐直接克隆公开仓库：

```bash
mkdir -p /www/wwwroot
cd /www/wwwroot
git clone https://github.com/JOHNNY-beep456/HCMCL-CE.git
cd /www/wwwroot/HCMCL-CE
```

确认服务端目录：

```bash
ls /www/wwwroot/HCMCL-CE/server
# app.ts / package.json / web / ... 存在
```

> 如果你的部署目录不是 `/www/wwwroot/HCMCL-CE`，下文所有路径同步替换即可；
> 服务端始终是 **CE 仓库内的 `server/`**。

---

## 4. 安装依赖并构建

在 **CE 仓库根** 执行（不是 `server/` 内）：

```bash
cd /www/wwwroot/HCMCL-CE
npm ci
npm run build:server
```

`build:server` 会依次构建：

1. `packages/plugin-manifest`（共享 manifest 校验）；
2. `server`（TypeScript → `server/dist`）；
3. `server/web`（Astro → `server/web/dist`，含介绍页、市场、开发者后台与文档）。

构建完成后检查：

```bash
test -f server/dist/index.js
test -f server/web/dist/index.html
```

如果服务器内存不足导致构建失败，可在本地执行 `npm run build:server` 后上传
`server/dist`、`server/web/dist` 与根 `node_modules`，或使用 Docker 构建产物。

---

## 5. 配置环境变量

在 `server/` 下创建 `.env`（不要提交到 Git）：

```bash
cd /www/wwwroot/HCMCL-CE/server
cp .env.example .env
chmod 600 .env
```

编辑 `.env`：

```dotenv
CE_BASE_URL=https://ce.example.com
CE_HOST=127.0.0.1
CE_PORT=8787
CE_SESSION_SECRET=粘贴 openssl rand -hex 32 的输出
CE_DATABASE_URL=./data/ce.db
CE_ARTIFACT_DIR=./data/artifacts
CE_GITHUB_CLIENT_ID=你的 GitHub OAuth Client ID
CE_GITHUB_CLIENT_SECRET=你的 GitHub OAuth Client Secret
CE_ADMIN_GITHUB_IDS=12345678,87654321
```

生成会话密钥：

```bash
openssl rand -hex 32
```

关键说明：

- `CE_BASE_URL` 必须是**最终对外访问的 HTTPS 域名**，末尾不要带 `/`；
  OAuth 回调、Cookie `Secure`、站点链接都依赖它。
- `CE_HOST=127.0.0.1` 时 8787 不暴露公网，由 Nginx 反代；
  Docker 部署才使用 `0.0.0.0`。
- `CE_ADMIN_GITHUB_IDS` 是 GitHub **数字 ID**，不是用户名：
  `curl -s https://api.github.com/users/你的用户名 | grep '"id"'`。
- 当前版本只使用本地磁盘保存插件包，S3 配置尚未实现。

---

## 6. 数据目录权限

```bash
cd /www/wwwroot/HCMCL-CE
mkdir -p server/data/artifacts
chown -R www:www server/data
chmod 750 server/data
chmod 600 server/.env
```

如果 PM2 以 `root` 运行，则改为 `chown -R root:root server/data`；
**PM2 用户必须与数据目录属主一致**，否则上传插件会报 `EACCES`。

---

## 7. GitHub OAuth 应用

GitHub → Settings → Developer settings → **OAuth Apps** → New OAuth App：

| 字段 | 值 |
| --- | --- |
| Application name | HCMCL CE（可自定义） |
| Homepage URL | `https://ce.example.com` |
| Authorization callback URL | `https://ce.example.com/api/v1/auth/github/callback` |

创建后把 Client ID / Client Secret 填入 `.env`。
OAuth scope 由服务端固定为 `read:user`，只读取公开资料。

> 使用子路径（如 `https://example.com/ce`）会改变回调和静态资源路径，首版建议使用独立域名。

---

## 8. 启动服务

### 8.1 推荐：PM2

```bash
cd /www/wwwroot/HCMCL-CE/server
pm2 start dist/index.js \
  --name hcmcl-ce-server \
  --cwd /www/wwwroot/HCMCL-CE/server \
  --time
pm2 save
pm2 startup systemd -u www --hp /home/www
```

执行 `pm2 startup` 输出的那条 `sudo env PATH=...` 命令，确保开机自启。

检查：

```bash
pm2 status
curl -s http://127.0.0.1:8787/healthz
```

预期返回：

```json
{"ok":true,"service":"hcmcl-ce-server","version":"0.1.0-dev1"}
```

### 8.2 可选：宝塔 Node 项目管理器

宝塔 → 网站 → **Node 项目** → 添加：

| 字段 | 值 |
| --- | --- |
| 项目目录 | `/www/wwwroot/HCMCL-CE/server` |
| 启动选项 | `node` |
| 启动文件 | `dist/index.js` |
| 项目端口 | `8787` |
| 运行用户 | `www` |
| 环境变量 | 与 `.env` 一致（或让项目读取 `.env`） |

宝塔可能会自动创建反向代理；仍建议按第 9 节核对 Nginx 配置。

> 不要把启动目录设为仓库根；服务端依赖 `process.cwd()/web/dist` 提供站点。

---

## 9. Nginx 反向代理与 HTTPS

### 9.1 建站

宝塔 → 网站 → 添加站点：

- 域名：`ce.example.com`
- 根目录：任意（例如 `/www/wwwroot/HCMCL-CE/server/web/dist`，但实际由反代提供）
- PHP：纯静态 / 不使用 PHP

### 9.2 SSL

在站点设置 → SSL：

1. 申请 Let's Encrypt 证书；
2. 开启“强制 HTTPS”。

`CE_BASE_URL` 必须同步改为 `https://...` 并重启服务，否则 OAuth Cookie 与回调会不一致。

### 9.3 反向代理

站点设置 → 反向代理 → 添加：

- 代理名称：`hcmcl-ce`
- 目标 URL：`http://127.0.0.1:8787`
- 发送域名：`$host`

在生成的配置或“配置文件”中加入/确认：

```nginx
location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 120s;
    client_max_body_size 25m;
}
```

说明：

- 插件上传上限为 **20 MiB**，Nginx 留到 25 MiB，避免 413。
- 不需要 WebSocket。
- 不要让静态站点再单独配置 `/api` 目录，否则会绕过 Fastify。

### 9.4 防火墙

宝塔安全 + 云厂商安全组：

- 允许：`80/tcp`、`443/tcp`
- 禁止公网：`8787/tcp`

验证：

```bash
ss -lntp | grep 8787
# 期望 127.0.0.1:8787，而不是 0.0.0.0:8787
```

---

## 10. 首次验收

按顺序检查：

```bash
# 1. 本机健康检查
curl -s http://127.0.0.1:8787/healthz

# 2. 域名与 HTTPS
curl -I https://ce.example.com/
curl -s https://ce.example.com/api/v1/meta

# 3. 页面
# 浏览器打开：
#   https://ce.example.com/           介绍页
#   https://ce.example.com/plugins    插件市场
#   https://ce.example.com/docs/      插件开发文档
#   https://ce.example.com/developers 开发者后台
#   https://ce.example.com/admin      审核后台
```

然后完整走一遍：

1. 用 GitHub 登录开发者后台；
2. 创建插件（反域名 id、许可证、仓库）；
3. 上传 `.hcmplug`（可用 `packages/plugin-cli` 的 `pack` 生成）；
4. 提交审核；
5. 用管理员账号打开 `/admin`，通过审核；
6. `/plugins` 能看到插件；
7. 启动器插件市场可搜索并安装。

### 启动器如何指向你的服务端

CE 启动器的服务端地址在**构建时**通过环境变量注入：

```bash
# Linux / macOS
export CE_SERVER_BASE=https://ce.example.com
npm run build:tauri

# Windows PowerShell
$env:CE_SERVER_BASE = "https://ce.example.com"
npm run build:tauri
```

官方分发的 CE 安装包指向官方服务端；私有部署需要自行构建启动器。
`CE_SERVER_BASE` 同时用于更新、公告与插件市场，必须与 `CE_BASE_URL` 一致。

---

## 11. 日常运维

### 11.1 查看日志

```bash
pm2 logs hcmcl-ce-server --lines 100
pm2 status
```

Fastify 当前关闭了请求日志；访问日志看宝塔站点的 Nginx 日志。
`node:sqlite` 在 Node 22 可能输出 `ExperimentalWarning`，属于提示，不影响运行。

### 11.2 重启 / 重载

```bash
pm2 restart hcmcl-ce-server
# 或配置变更后
pm2 reload hcmcl-ce-server --update-env
```

### 11.3 备份

需要备份：

- `server/data/ce.db`（SQLite，含 WAL/SHM 文件时先停服务或使用 `.backup`）
- `server/data/artifacts/`（插件包）
- `server/.env`

示例：

```bash
mkdir -p /www/backup/hcmcl-ce
tar -czf /www/backup/hcmcl-ce/ce-$(date +%F-%H%M).tar.gz \
  -C /www/wwwroot/HCMCL-CE/server data .env
```

恢复：停服务 → 解压覆盖 `server/data` 与 `.env` → 启动。

### 11.4 升级

```bash
cd /www/wwwroot/HCMCL-CE
git pull --ff-only
npm ci
npm run build:server
pm2 reload hcmcl-ce-server --update-env
```

升级前先备份。数据库表使用 `CREATE TABLE IF NOT EXISTS` 幂等创建；
如后续版本新增迁移，以仓库版本说明为准。

### 11.5 SQLite 并发边界

当前服务端使用单文件 SQLite，**只能单实例运行**：

- 不要开多个 PM2 实例；
- 不要做多机负载均衡共享同一数据库；
- 需要横向扩展时再迁移 Postgres（当前版本未提供）。

---

## 12. 常见问题

| 现象 | 排查 |
| --- | --- |
| 502 Bad Gateway | `pm2 status` 是否 online；`curl 127.0.0.1:8787/healthz`；`CE_HOST`/端口是否一致 |
| 启动报 `node:sqlite` 不存在 | Node < 22.5；用宝塔 Node 管理器切到 22 LTS |
| 上传插件 413 | Nginx `client_max_body_size` 调到 25m |
| GitHub 登录后回到首页但未登录 | `CE_BASE_URL` 的协议/域名与回调不一致；必须 HTTPS；检查代理 `Host` / `X-Forwarded-Proto` |
| OAuth `state` 校验失败 | 回调域名与 `CE_BASE_URL` 不同，或 Cookie 被跨域/HTTP 阻断 |
| 管理后台 403 | `CE_ADMIN_GITHUB_IDS` 填了用户名而不是数字 ID |
| `/docs` 404 | 未构建 `server/web`；检查 `server/web/dist/index.html` |
| 插件安装报 `EACCES` | `server/data` 属主与 PM2 运行用户不一致 |
| 插件下载哈希失败 | 插件包损坏或被中间层改写；重新上传并核对 SHA-256 |
| 启动器市场为空 | 没有已审核插件；管理员在 `/admin` 通过审核 |
| 启动器连不上私有服务端 | 启动器构建时未设置 `CE_SERVER_BASE`，仍是官方地址 |
| 数据库 locked | 启动了多个服务进程；只保留一个 PM2 实例 |

---

## 13. 安全清单

- [ ] `.env` 权限 600，且未提交到 Git；
- [ ] `CE_SESSION_SECRET` 为随机 32 字节以上；
- [ ] `CE_ADMIN_GITHUB_IDS` 使用数字 ID；
- [ ] 8787 不对公网开放；
- [ ] 全站 HTTPS，`CE_BASE_URL` 与回调一致；
- [ ] 定期备份 `server/data` 与 `.env`；
- [ ] 审核插件权限与仓库，遵守 `docs/review-policy.md`；
- [ ] 分发启动器二进制时提供对应 GPL 源码；
- [ ] 发现恶意插件立即在 `/admin` 下架。

可选的 Nginx 限流（按需）：

```nginx
limit_req_zone $binary_remote_addr zone=ce_auth:10m rate=10r/m;

location /api/v1/auth/ {
    limit_req zone=ce_auth burst=5 nodelay;
    proxy_pass http://127.0.0.1:8787;
    # 其余 proxy_set_header 同上
}
```

当前服务端未内置登录限流，公网部署建议在 Nginx 层补充。

---

## 14. 可选：Docker 部署

仓库提供 `server/Dockerfile` 与 `server/docker-compose.yml`：

```bash
cd /www/wwwroot/HCMCL-CE/server
cp .env.example .env
# 编辑 .env，CE_HOST 不需要改（容器内默认 0.0.0.0）
docker compose up -d --build
```

Docker 下 `server/data` 挂载到宿主机，Nginx 仍反代到 `127.0.0.1:8787`。
宝塔服务器若未安装 Docker，使用第 8.1 节的 PM2 方式即可。
