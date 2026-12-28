---
title: CLIProxyAPI 部署与插件启用
date: 2026-12-28 10:45
tags: [docker, ai, deployment, proxy]
---

# CLIProxyAPI 部署与插件启用

CLIProxyAPI 将多种模型提供商和 CLI 账户接入统一的兼容 API，供编码工具、聊天客户端和 SDK 调用。功能定位及接入关系见 [CLIProxyAPI 介绍](../../ai/applications/cliproxyapi/)。

部署采用 Docker Compose，**默认开启动态插件能力**，持久化配置、认证文件、日志和插件。配置按官方 v8.1.39 示例核对，镜像采用官方 Compose 使用的 `eceasy/cli-proxy-api:latest`。正式环境可在验收后记录镜像 digest 并固定，版本升级时同步核对配置与插件兼容性。

## 部署准备

准备已安装 Docker Engine 与 Compose 插件的 Linux 主机，并确认能访问镜像仓库、所选模型上游和 GitHub 插件资源。可参考 [Debian 安装 Docker](../install-docker/) 完成环境准备。

创建独立应用目录，后续命令均在该目录执行。

```bash
mkdir -p /app/cliproxyapi/{auths,logs,plugins}
cd /app/cliproxyapi
touch config.yaml
chmod 700 auths
chmod 600 config.yaml
```

目录布局如下。

```text
/app/cliproxyapi/
├── docker-compose.yml
├── config.yaml
├── auths/
├── logs/
└── plugins/
```

| 路径 | 用途 |
| --- | --- |
| `config.yaml` | v8 主配置、访问密钥、插件开关与插件参数 |
| `auths/` | OAuth 认证文件与相关持久化数据 |
| `logs/` | 开启文件日志后的输出 |
| `plugins/` | 插件商店下载或手动安装的动态插件文件 |

## 配置服务

### 编写主配置

将以下内容写入 `config.yaml`，替换客户端密钥与管理密钥。可以分别执行 `openssl rand -hex 32` 生成两组随机值，并保存在密码管理工具中。

```yaml
config-version: 8

server:
  host: "0.0.0.0"
  port: 8317

management:
  # Docker 端口转发的请求通常以非容器回环地址到达
  allow-remote: true
  secret-key: "REPLACE_WITH_MANAGEMENT_KEY"
  disable-control-panel: false

access:
  api-keys:
    - "REPLACE_WITH_CLIENT_KEY"

oauth:
  auth-dir: "/root/.cli-proxy-api"

observability:
  logs:
    logging-to-file: true

plugins:
  enabled: true
  dir: "/CLIProxyAPI/plugins"
  configs: {}
```

- **客户端密钥**用于 `/v1/models`、`/v1/chat/completions` 等模型接口，填入客户端的 API Key 设置。
- **管理密钥**用于管理面板与 `/v8/management`，留空会使管理路由返回 404。首次启动会将明文密钥哈希写回配置，调用接口时继续使用原始明文。
- **插件全局开关**由 `plugins.enabled` 控制，插件安装后还有各自的启用状态和专属配置。
- **容器监听地址**使用 `0.0.0.0`，宿主机通过 Compose 的回环地址绑定控制入口范围。

### 编写 Compose 配置

将以下内容写入 `docker-compose.yml`。

```yaml
services:
  cli-proxy-api:
    image: eceasy/cli-proxy-api:latest
    container_name: cli-proxy-api
    restart: unless-stopped
    environment:
      TZ: Asia/Shanghai
    ports:
      - "127.0.0.1:8317:8317"
    volumes:
      - ./config.yaml:/CLIProxyAPI/config.yaml
      - ./auths:/root/.cli-proxy-api
      - ./logs:/CLIProxyAPI/logs
      - ./plugins:/CLIProxyAPI/plugins
```

配置文件保持可写挂载，以便服务保存密钥哈希和管理 API 修改的配置。插件目录也需要可写，插件商店会将安装文件保存在该目录。

该配置将服务暴露到宿主机 `127.0.0.1:8317`。远程服务器部署后，可通过 SSH 隧道在本地浏览器访问。

```bash
ssh -N -L 8317:127.0.0.1:8317 user@server
```

默认配置优先通过 SSH 隧道访问管理面板。若通过 Nginx 反代，可在服务端将管理入口限制为可信网络或 VPN，并配置 HTTPS。管理密钥仍须保密；未配置 TLS 与访问控制时，不要直接将管理接口暴露到公网。

```nginx
server {
    listen 443 ssl;
    server_name cliproxy.example.com;

    # 证书路径和访问来源按部署环境配置
    ssl_certificate     /etc/letsencrypt/live/cliproxy.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/cliproxy.example.com/privkey.pem;

    # 示例仅允许指定可信网段访问管理界面和管理 API
    location ~ ^/(management\.html|v8/management/) {
        allow 10.20.0.0/16;
        deny all;
        proxy_pass http://127.0.0.1:8317;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:8317;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

将域名、证书路径和可信网段替换为实际值。若反代部署在另一容器或主机，先调整 Compose 端口绑定和上游地址，确保 8317 只允许反代来源访问。反代管理入口前还应核对 ACL、TLS、代理来源可信配置及 WebSocket/SSE 转发行为。

## 启动服务与管理面板

CLIProxyAPI 内置浏览器管理面板，可在线维护配置、管理 OAuth 认证及检查插件状态。面板由服务托管，入口为 `http://<服务地址>:8317/management.html`。动态插件与管理面板是两项独立能力，插件可通过面板或管理 API 安装和启用。

```bash
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
docker compose logs --tail=100 cli-proxy-api
```

浏览器访问 `http://127.0.0.1:8317/management.html`，使用管理密钥连接。面板资源需要从 GitHub 下载，首次访问可能需要等待网络请求完成。登录后可在线配置上游凭据、查看认证状态和浏览插件商店；菜单名称可能随上游版本更新变化。

配置后续命令使用的变量，值与主配置保持一致。

```bash
export CPA_BASE_URL="http://127.0.0.1:8317"
read -rsp 'Management key: ' CPA_MANAGEMENT_KEY
echo
export CPA_MANAGEMENT_KEY
read -rsp 'Client API key: ' CPA_CLIENT_KEY
echo
export CPA_CLIENT_KEY
```

## 安装并验证插件

### 检查运行包支持与全局开关

```bash
curl --fail-with-body -i \
  -H "Authorization: Bearer $CPA_MANAGEMENT_KEY" \
  "$CPA_BASE_URL/v8/management/plugins"

curl --fail-with-body -sS \
  -H "Authorization: Bearer $CPA_MANAGEMENT_KEY" \
  "$CPA_BASE_URL/v8/management/config/plugins"
```

检查响应头中的 `X-CPA-SUPPORT-PLUGIN: 1` 和配置中的 `enabled: true`。响应头表示当前运行包具备插件编译支持，插件列表用于确认实际发现和注册情况。

如果运行包缺少插件支持，替换为支持插件的官方构建。使用 GitHub Linux 二进制部署时，选择默认 Linux 发行包，带 `_no-plugin` 的发行包关闭了动态插件支持。

### 从管理面板安装

管理面板的插件商店可用于查看可用插件、阅读条目说明并发起安装，之后可在插件管理区域核对启用状态与配置。插件商店可见不代表插件已加载生效，安装前确认运行包支持插件且全局开关已开启，完成后再检查注册和实际启用状态。

### 通过管理 API 安装

需要自动化或排障时，可获取插件商店列表，按实际返回内容选择插件 ID，并阅读插件说明中的配置要求。

```bash
curl --fail-with-body -sS \
  -H "Authorization: Bearer $CPA_MANAGEMENT_KEY" \
  "$CPA_BASE_URL/v8/management/plugins/store"

# 将实际商店条目的 ID 填入变量
export CPA_PLUGIN_ID="REPLACE_WITH_PLUGIN_ID"

curl --fail-with-body -sS -X POST \
  -H "Authorization: Bearer $CPA_MANAGEMENT_KEY" \
  "$CPA_BASE_URL/v8/management/plugins/store/$CPA_PLUGIN_ID/install"
```

安装接口会下载并启用对应插件。官方商店源会自动包含，额外商店源可通过 `plugins.store-sources` 添加。插件会在服务进程内加载，应按插件来源、权限和用途选择安装对象。

需要显式开启单个插件时执行以下命令。

```bash
curl --fail-with-body -sS -X PUT \
  -H "Authorization: Bearer $CPA_MANAGEMENT_KEY" \
  -H "Content-Type: application/json" \
  --data 'true' \
  "$CPA_BASE_URL/v8/management/config/plugins/configs/$CPA_PLUGIN_ID/enabled"
```

手动配置时，将真实插件 ID 写入 `plugins.configs`。插件 ID 对应动态库文件去掉扩展名后的名称，专属字段按插件说明填写。

```yaml
plugins:
  enabled: true
  dir: "/CLIProxyAPI/plugins"
  configs:
    actual-plugin-id:
      enabled: true
      priority: 1
```

### 确认插件实际生效

```bash
curl --fail-with-body -sS \
  -H "Authorization: Bearer $CPA_MANAGEMENT_KEY" \
  "$CPA_BASE_URL/v8/management/plugins"

docker compose logs --tail=100 cli-proxy-api
```

确认全局 `plugins_enabled` 为真，并查看目标条目的 `registered`、`effective_enabled` 等加载状态。结合插件说明执行一次对应功能请求，确认其行为符合预期。

手动部署动态库时，按平台放入 `plugins/<GOOS>/<GOARCH>/` 或插件根目录，容器使用 Linux 平台。插件必须匹配运行平台、架构及宿主构建兼容要求。更换手动安装的动态库后重启服务并重新检查加载状态。

## 接入模型上游

### 使用 OpenAI 兼容 API Key

在 `config.yaml` 中追加以下配置，将上游地址、上游密钥和模型名称替换为实际值。

```yaml
api-keys:
  openai-compatibility:
    - name: "my-upstream"
      base-url: "https://your-provider.example/v1"
      keys:
        - api-key: "REPLACE_WITH_UPSTREAM_KEY"
      models:
        - name: "actual-upstream-model"
          alias: "my-model"
```

`base-url` 按提供商公布的 OpenAI 兼容基础地址填写。上游凭据保存在 `api-keys`，客户端访问凭据保存在 `access.api-keys`。

```bash
docker compose restart cli-proxy-api
```

### 使用 OAuth 账户

也可按管理面板所选提供商的登录流程完成 OAuth 授权，认证文件会保存在挂载的 `auths/` 中。可用模型与账户权限、订阅和提供商渠道相关。

CLI 登录流程可能启动独立回调端口，按对应提供商的官方登录说明补充端口映射或 SSH 转发。上面的 Compose 只映射 API 和管理面板共用的 8317 端口，适用于先通过 API Key 验证服务的场景。

## 验证模型请求

先查询代理实际公开的模型列表。

```bash
curl --fail-with-body -sS \
  -H "Authorization: Bearer $CPA_CLIENT_KEY" \
  "$CPA_BASE_URL/v1/models"
```

使用前面配置的 `my-model` 别名测试一次请求。使用其他渠道时，将 `model` 改为模型列表返回的实际 ID。

```bash
curl --fail-with-body -sS \
  -H "Authorization: Bearer $CPA_CLIENT_KEY" \
  -H "Content-Type: application/json" \
  "$CPA_BASE_URL/v1/chat/completions" \
  --data '{
    "model": "my-model",
    "messages": [{"role": "user", "content": "请简短介绍你的能力。"}]
  }'
```

客户端的 OpenAI 兼容 Base URL 填写 `http://127.0.0.1:8317/v1`，API Key 使用客户端密钥。客户端位于其他容器或主机时，使用其可达的服务地址。

## 日常维护

```bash
# 查看日志
docker compose logs -f --tail=100 cli-proxy-api

# 更新镜像并重建服务
docker compose pull
docker compose up -d

# 停止服务
docker compose down
```

升级前备份 `config.yaml`、`auths/` 和 `plugins/`，并记录当前镜像 digest。升级后依次检查管理接口、插件注册状态、模型列表和真实模型请求。插件跨宿主版本升级时，按插件发布说明同步更新兼容构建。

## 常见问题

| 现象 | 排查方式 |
| --- | --- |
| 管理 API 返回 404 | 确认 `management.secret-key` 已填写，管理接口使用 `/v8/management` |
| 管理 API 返回 401 或 403 | 核对原始管理密钥，以及容器场景的 `management.allow-remote` 设置 |
| 面板资源下载失败 | 查看日志，检查容器到 GitHub 的网络连通性；可以按官方说明改用本地面板资源 |
| 插件已启用但没有生效 | 同时核对全局开关、单插件开关、运行包支持、注册状态及插件专属配置 |
| 动态库加载失败 | 核对 Linux 平台、CPU 架构与宿主/插件构建兼容性 |
| 模型列表为空或请求失败 | 确认已接入上游，核对授权状态、模型别名和上游返回信息 |
| 重建后插件或登录状态丢失 | 检查 `plugins/`、`auths/` 是否挂载到配置指定的容器路径 |

官方已公告于 **2027 年 1 月 1 日 00:00 UTC（北京时间 08:00）** 下线 `/v0/management` 下的内置管理 API，新增集成使用 `/v8/management`。插件自定义管理接口及资源路径按各自插件说明处理。

## 参考资料

- [官方 v8.1.39 配置模板](https://github.com/router-for-me/CLIProxyAPI/blob/v8.1.39/config.example.yaml)
- [官方 Docker Compose](https://github.com/router-for-me/CLIProxyAPI/blob/main/docker-compose.yml)
- [v8 管理 API](https://help.router-for.me/management/apiv8.html)
- [插件开发与加载说明](https://help.router-for.me/plugin/development.html)
- [版本发布与发行包](https://github.com/router-for-me/CLIProxyAPI/releases)
- [管理 API 迁移公告](https://github.com/router-for-me/CLIProxyAPI/blob/main/README_CN.md)
