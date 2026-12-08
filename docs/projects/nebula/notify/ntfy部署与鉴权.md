---
title: ntfy 附件存储与登录鉴权配置
date: 2026-12-08 21:00
tags: [configuration, storage, auth, docker, deployment]
---

# ntfy 附件存储与登录鉴权配置

本文说明自托管 ntfy 的附件存储和登录鉴权配置。示例按 Docker Compose 部署编写，敏感信息使用占位符表示；不要把密码、Token、对象存储密钥或私钥提交到仓库。

> 配置项和默认值可能随 ntfy 版本变化。本文按当前官方版本资料整理；实际部署前请以所用镜像版本的 `ntfy serve --help` 和对应 `server.yml` 示例为准。

## 1. 现象与根因

发送附件时，如果 ntfy 返回：

```json
{"code":40014,"http":400,"error":"invalid request: attachments not allowed"}
```

通常是服务端没有同时配置以下两项：

- `base-url`：附件下载地址的公开基础 URL；
- `attachment-cache-dir`：附件实际保存目录，或者对象存储的 `s3://` 地址。

只挂载 `/var/cache/ntfy` 并不会自动启用附件能力。配置修改后必须重建/重启 ntfy 容器，再用真实的 `PUT` 或 `POST` 附件请求验证。

## 2. 推荐目录与挂载

宿主机目录示例：

```text
/opt/ntfy/
├── docker-compose.yml
├── data/                 # server.yml、用户数据库等配置和持久化数据
└── cache/                # 附件缓存
    └── attachments/
```

`docker-compose.yml` 的关键挂载建议如下：

```yaml
services:
  ntfy:
    image: binwiederhier/ntfy
    container_name: ntfy
    command: ["serve"]
    user: "1000:1000"
    volumes:
      - ./cache:/var/cache/ntfy
      - ./data:/etc/ntfy
    ports:
      - "18000:80"
    restart: unless-stopped
```

启动前确保容器用户可以写入附件目录：

```bash
mkdir -p /opt/ntfy/cache/attachments /opt/ntfy/data
chown -R 1000:1000 /opt/ntfy/cache /opt/ntfy/data
```

如果使用非 root 用户运行容器，宿主机目录的属主/属组必须与 Compose 中的 `user` 一致；否则配置正确也会因权限不足而上传失败。

## 3. 开启附件存储

在宿主机的 `/opt/ntfy/data/server.yml` 中加入或修改以下配置。`<ntfy-public-url>` 替换成实际的 HTTPS 访问地址，不要填内网地址或服务器 IP：

```yaml
base-url: "https://<ntfy-public-url>"

# 必填：启用本地附件缓存
attachment-cache-dir: "/var/cache/ntfy/attachments"

# 按磁盘容量和业务需要调整
attachment-total-size-limit: "5G"
attachment-file-size-limit: "15M"
attachment-expiry-duration: "3h"

# 反向代理后按真实客户端地址限流
behind-proxy: true
```

说明：

- `attachment-cache-dir` 是**容器内路径**，必须落在 `/var/cache/ntfy` 挂载中；宿主机对应 `/opt/ntfy/cache/attachments`。
- `attachment-total-size-limit` 限制整个附件缓存；`attachment-file-size-limit` 限制单个文件；`attachment-expiry-duration` 控制过期清理时间。过期时间不能超过 `cache-duration`，否则消息缓存先过期后，附件也无法按预期访问。
- 附件目录由 ntfy 完全接管，可能删除过期文件；不要与其他业务文件共用目录。反向代理场景还应设置 `behind-proxy: true`，并只信任受控代理转发的客户端 IP 头。
- 若使用 S3 兼容对象存储，可将 `attachment-cache-dir` 写成 `s3://...`；访问密钥只能通过受保护的环境变量或 Secret 注入，不能写入文档、Compose 文件或日志。

修改后重建容器：

```bash
cd /opt/ntfy
docker compose up -d --force-recreate ntfy
docker compose logs --tail=100 ntfy
```

## 4. 配置登录鉴权

### 4.1 服务端配置

在同一个 `/opt/ntfy/data/server.yml` 中配置：

```yaml
# 用户和 ACL 数据库；/etc/ntfy 已映射到 /opt/ntfy/data
auth-file: "/etc/ntfy/user.db"
auth-default-access: "deny-all"

enable-login: true
require-login: true
```

配置含义：

- `auth-file` 启用本地 SQLite 用户/ACL 数据库，并应放在持久化挂载中；
- `auth-default-access: deny-all` 使没有明确 ACL 的主题默认拒绝访问，避免误把服务变成公开读写；
- `enable-login: true` 允许通过 Web/API 登录；
- `require-login: true` 只要求 Web 应用的所有动作登录（未登录时跳转登录页），不是 API 全局鉴权开关；API 是否需要认证、能否读写，仍由用户 ACL 和 `auth-default-access` 决定。

不要把 `auth-default-access` 保持为默认的 `read-write` 用于生产环境。鉴权开启后，客户端发布和订阅应携带登录用户的访问 Token 或 Basic Auth；附件上传随发布请求接受主题 ACL 控制。需要注意，ntfy 返回的附件下载 URL 是带有不可预测消息 ID 的访问凭据，持有 URL 的客户端可能无需再次提供 Authorization 即可下载，因此敏感附件不要依赖主题 ACL 保护。

### 4.2 创建用户和 Token

先启动一次 ntfy，使 `auth-file` 对应的 SQLite 数据库自动创建；确认容器正常运行后，再在容器内执行用户管理命令。命令会提示输入密码，密码不会出现在命令历史中：

```bash
cd /opt/ntfy
docker compose up -d ntfy
docker compose exec ntfy ntfy user add --config /etc/ntfy/server.yml <username>
```

需要管理员管理所有主题时，可创建管理员角色；普通用户应使用主题 ACL：

```bash
docker compose exec ntfy ntfy user add --config /etc/ntfy/server.yml --role=admin <admin-username>
docker compose exec ntfy ntfy access --config /etc/ntfy/server.yml <username> <topic> rw
```

`ntfy access` 的完整形式是 `ntfy access [USERNAME [TOPIC [PERMISSION]]]`；`rw`（或 `read-write`）表示读写，也可使用 `ro`/`read-only`、`wo`/`write-only` 或 `deny`/`none`。`everyone` 或 `*` 代表匿名用户。管理员用户对所有主题拥有读写权限，不受普通用户 ACL 约束；生产环境不要给匿名用户或普通用户配置 `*` 全部读写权限。查看和修改 ACL 前先确认命令运行的是持久化的 `auth-file`。

需要程序长期调用时，使用 Token 代替保存用户密码：

```bash
docker compose exec ntfy ntfy token add --config /etc/ntfy/server.yml --expires=30d --label=<service-label> <username>
```

命令输出的 Token 只显示一次，应立即保存到密码管理器或部署平台 Secret。不要把真实 Token 写进脚本、仓库、文档、截图或日志。

客户端示例（Basic Auth 只应通过 HTTPS 使用；程序调用优先使用 Token）：

```bash
# 使用 Token 发布消息
curl -H "Authorization: Bearer <ntfy-token>" \
  -d "消息正文" \
  "https://<ntfy-public-url>/<topic>"

# 临时人工验证：Basic Auth
curl -u "<username>:<password>" \
  -d "消息正文" \
  "https://<ntfy-public-url>/<topic>"

# 上传附件；服务端会返回附件元数据和下载地址
curl -X PUT \
  -H "Authorization: Bearer <ntfy-token>" \
  -H "Filename: example.txt" \
  --data-binary @example.txt \
  "https://<ntfy-public-url>/<topic>"
```

## 5. 反向代理注意事项

ntfy 位于 Nginx 等反向代理后时，代理至少要完整转发长连接、请求体和必要请求头。附件上传还需要放宽请求体大小限制：

```nginx
location / {
    proxy_pass http://127.0.0.1:18000;
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_request_buffering off;
    client_max_body_size 15m;
    proxy_read_timeout 3600s;
}
```

将 `client_max_body_size` 设为不小于 `attachment-file-size-limit`。上例中的 `proxy_read_timeout` 应替换为实际秒数，例如 `3600s`；不要直接复制无效占位值。变更 Nginx 前先执行配置检查，再平滑 reload：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## 6. 验证清单

1. 检查配置文件中 `base-url` 与 `attachment-cache-dir` 均已设置。
2. 检查宿主机 `/opt/ntfy/cache/attachments` 存在，并且容器用户可写。
3. 检查 `/v1/health` 返回 HTTP `200` 和健康状态；`/v1/config` 仅返回公开配置，可用于辅助确认登录开关，但不要记录完整响应。
4. 使用测试 Token 上传小文件：

   ```bash
   printf 'attachment test\n' > /tmp/attachment-test.txt
   curl -fsS -X PUT \
     -H "Authorization: Bearer <ntfy-token>" \
     -H "Filename: attachment-test.txt" \
     --data-binary @/tmp/attachment-test.txt \
     "https://<ntfy-public-url>/<topic>"
   ```

5. 确认返回 HTTP `200`，并检查 `/opt/ntfy/cache/attachments` 出现文件或对应对象存储中出现对象。
6. 分别验证鉴权失败和权限不足：错误密码或错误 Bearer Token 预期为 `401`；匿名访问 `deny-all` 主题、或已认证用户没有该主题权限，预期为 `403`。不要使用真实业务主题做测试。附件下载 URL 需单独测试其过期行为，不要把下载成功理解为 ACL 校验成功。
7. 检查容器日志中没有 `permission denied`、`attachments not allowed` 或反向代理 `413`。

## 7. 敏感信息处理

- 文档只写路径、配置键和占位符，不写服务器 IP、密码、用户真实 Token、S3 密钥或私钥。
- `server.yml`、`user.db` 和附件目录应纳入备份与权限管理，但不要提交 Git。
- 变更鉴权配置前先确认已有管理员 Token/密码可用，避免把自己锁在服务外。
- 生产环境建议使用 HTTPS，并限制管理命令和 Docker Socket 的访问权限。
