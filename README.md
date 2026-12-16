# Home Portal SSO

面向家庭自建服务的统一门户与轻量 SSO 示例。项目提供登录入口、应用目录、多账户权限管理，以及适配手机主屏幕的 PWA。默认配置全部使用示例域名和示例内网地址，部署前请按自己的网络环境修改。

## 功能

- **轻量 SSO**：基于 Python 标准库实现认证服务，无第三方 Python 依赖；Nginx 使用 `auth_request` 在反向代理层鉴权。
- **多账户和细粒度授权**：管理员可创建账户、启停账户、重置普通账户密码，并按应用分配可见与访问权限。
- **会话即时撤销**：停用账户、修改密码或权限会递增账户令牌版本，使已有会话失效。
- **主题与动效**：支持节日主题自动识别和手动选择；圣诞主题包含降雪效果，粒子动效由 `fx-kernel.wasm` 驱动，页面提供像素风吉祥物。
- **PWA**：提供 Web App Manifest、Service Worker、专属图标和 iOS 主屏幕图标。
- **内外网入口**：服务目录可为每项服务配置外网地址和局域网地址，在适用的客户端环境中选择入口。

## 架构

```text
浏览器 / PWA
    │
    ▼
上游 HTTPS 反向代理（证书与公网入口）
    │ HTTP
    ▼
Nginx（门户静态资源 + auth_request 子域名鉴权）
    ├── /auth/* ──> Python SSO（127.0.0.1:18081）
    └── 应用代理 ──> 各家庭服务
```

Nginx 配置示例监听 `127.0.0.1:18080`，适合由 NAS 上已有的 HTTPS 反向代理转发。请确认上游代理传递正确的 `Host`、`X-Forwarded-Proto`，且只有可信代理可以访问 Nginx 监听端口。

## 目录结构

```text
app/                    Python SSO 服务与密码管理工具
config/                 服务目录示例；运行时配置不提交
nginx/                  Nginx 示例配置与密钥模板
portal/                 门户页面、主题动效、PWA 和 WASM 资源
tests/                  多账户认证集成测试
docker-compose.yml       容器编排示例
```

## 快速部署

要求：Docker Compose、一个可用的 HTTPS 反向代理，以及可解析到该反向代理的域名。下面以 `nas.example.com` 为例。

1. 克隆仓库并复制运行时配置：

   ```sh
   git clone https://github.com/cker321/home.git
   cd home
   cp config/services.example.json config/services.json
   cp nginx/default.conf.example nginx/default.conf
   cp nginx/secrets.inc.example nginx/secrets.inc
   ```

2. 修改 `config/services.json` 中的服务名称、外网地址和内网地址。修改 `nginx/default.conf` 的服务域名及上游地址，确保它们与服务清单对应。

3. 编辑 `docker-compose.yml` 中的默认域名，或在同目录创建 `.env`：

   ```dotenv
   SSO_BASE_DOMAIN=nas.example.com
   SSO_COOKIE_DOMAIN=.nas.example.com
   SSO_HTTPS_PORT=18443
   ```

   将 HTTPS 反向代理配置为转发至 `http://127.0.0.1:18080`。首次启动前，用下面的交互脚本生成旧版单账户格式的 `auth.json`。脚本会安全读取密码、生成 PBKDF2-SHA256 校验值和随机会话密钥；认证服务首次管理员登录时会自动迁移为多账户格式：

   ```sh
   python3 - <<'PY'
   import base64, getpass, hashlib, json, os
   password = getpass.getpass("设置 admin 密码（至少 8 位）: ")
   if len(password) < 8:
       raise SystemExit("密码至少需要 8 位")
   salt = os.urandom(16)
   record = {
       "kdf": "PBKDF2-SHA256",
       "iter": 200000,
       "salt": base64.b64encode(salt).decode("ascii"),
       "hash": base64.b64encode(hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 200000)).decode("ascii"),
       "session_secret": __import__("secrets").token_hex(32),
       "token_version": 1,
   }
   os.makedirs("config", exist_ok=True)
   fd = os.open("config/auth.json", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
   with os.fdopen(fd, "w") as f:
       json.dump(record, f, indent=2)
       f.write("\\n")
   os.chmod("config/auth.json", 0o600)
   PY
   ```

   已有管理员账户可通过 CLI 更新密码：

   ```sh
   python3 app/set_password.py ./config '替换成至少 8 位的新密码' admin
   ```

4. 启动服务：

   ```sh
   docker compose up -d
   docker compose ps
   ```

   门户监听 `127.0.0.1:18080`，认证服务默认监听 `127.0.0.1:18081`。首次登录使用 `admin` 账户。

> `auth.json` 内的管理员密码摘要需要先完成初始化。不要将真实的 `auth.json`、`secrets.inc`、`.env` 或密码提交到 Git。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SSO_BASE_DOMAIN` | `nas.example.com` | 门户根域名；该根域名及其一级子域名允许用于 SSO 校验与安全跳转 |
| `SSO_COOKIE_DOMAIN` | `.nas.example.com` | 登录 Cookie 的共享域名；应覆盖门户与受保护应用子域名 |
| `SSO_HTTPS_PORT` | `18443` | HTTPS 入口端口；同时接受标准端口 443 |
| `SSO_CONFIG_DIR` | `/app/config`（Compose 中为 `/etc/home-sso`） | 运行时认证与服务配置目录 |
| `SSO_BIND` | `127.0.0.1` | 认证服务监听地址 |
| `SSO_PORT` | `18081` | 认证服务监听端口 |

## 账户与权限

- 登录页使用账号和密码登录；旧版单账户认证配置会在首次管理员登录时迁移为 `admin` 多账户结构，并保留原有密码校验值。
- 管理员登录后可在账户管理面板创建普通账户、启用或停用账户、设置可访问的应用、重置普通账户密码和删除账户。
- 应用授权同时影响门户展示和 Nginx 子域名鉴权。服务清单中的 `id` 是权限标识；别名可写在 `externalAliases`。
- 管理接口校验同源请求。管理员密码可通过 `app/set_password.py <config_dir> <new_password> [username]` 更新；密码修改会让该账户的现有会话失效。
- 管理员账户不能从网页面板删除、停用或移除管理员权限。

## 节日主题与 WebAssembly

门户按日期识别万圣节、圣诞节、元旦和春节，并允许用户在外观设置中手动选择主题。圣诞主题会显示雪花粒子；其他主题有对应的颜色、装饰和像素吉祥物动效。`portal/fx-kernel.wasm` 是粒子计算内核，加载失败时页面可回退到普通渲染。

为启用 WebAssembly 流式编译和 `SharedArrayBuffer`，门户响应头包含 `Cross-Origin-Opener-Policy: same-origin`、`Cross-Origin-Embedder-Policy: require-corp` 和 `Cross-Origin-Resource-Policy: same-origin`。反向代理应保留这些响应头，并避免从未授权的跨源位置加载资源。

## 测试

项目不依赖外部测试框架。使用 Python 3 和 Node.js 执行语法检查与认证集成测试：

```sh
python3 -m py_compile app/auth_server.py app/set_password.py tests/test_multiuser.py
node --check portal/app.js
node --check portal/mascot.js
node --check portal/sw.js
python3 tests/test_multiuser.py
```

## 安全提示

- 本仓库是可定制的部署示例。部署前检查所有代理目标、域名、端口、Cookie 域和上游鉴权方式。
- 认证服务通过 `network_mode: host` 运行；请确保其只绑定回环地址，且防火墙不向公网开放认证端口。
- `config/auth.json` 与 `nginx/secrets.inc` 应由受信任管理员保护，并使用最小文件权限。
- 使用 HTTPS 对外提供门户；不要让不可信客户端直接访问 Nginx 内部监听端口。
- 登录接口带有进程内失败次数限制。对公网部署时，还应在网关或防火墙配置适当的访问限制与监控。
