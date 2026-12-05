---
title: OpenList 部署
date: 2026-12-05 14:10
tags: [openlist, docker, deployment, storage]
---

# OpenList

OpenList 是一个支持多种存储的「文件列表程序」：把本地目录、对象存储、网盘等挂到一个 Web 站点下，统一浏览、下载、上传，同时对外提供 WebDAV。它是 AList 的社区分支（AGPL-3.0），默认端口 `5244`。

本文给出 Docker Compose 部署方式，并说明公开文件与私有文件该怎么配置。

## 1. 目录与挂载约定

```text
/app/openlist/
├─ docker-compose.yml
├─ data/      # 容器内 /opt/openlist/data：配置、SQLite 数据库、缩略图
└─ files/     # 可选：本地存储的物理目录，作为某个「本地存储」的根文件夹
```

说明：

- `data`：**必须持久化**。`config.json`、数据库、元信息都在这里，不挂载等于容器一重建就丢配置
- `files`：本地存储指向的实体目录，可以按需挂多个（多块盘就多挂几行）

## 2. Compose 配置示例

`/app/openlist/docker-compose.yml`：

```yaml
services:
  openlist:
    image: openlistteam/openlist:v4.2.10
    container_name: openlist
    restart: unless-stopped
    ports:
      - "5244:5244"
    volumes:
      - ./data:/opt/openlist/data
      - ./files:/data/files
    environment:
      - UMASK=022
      - TZ=Asia/Shanghai
```

首次启动前先修目录权限：

```bash
cd /app/openlist
mkdir -p data files
sudo chown -R 1001:1001 data files
docker compose up -d
```

配置原因：

- **运行用户**：`v4.1.0` 之后镜像移除了 `PUID`/`PGID`，改为内置用户 `openlist`（UID/GID 均为 `1001`）。宿主机目录必须 `chown 1001:1001`，否则容器内无写权限
- 不想跟 `1001` 打交道的场景，可以在 compose 里显式指定运行身份：`user: '<uid>:<gid>'`（官方示例直接用 `user: '0:0'` 以 root 运行）
- `UMASK=022`：新建文件的默认权限，避免容器内创建的文件宿主机读不了
- `data` 与 `files` 分开挂载：配置/数据库和业务文件互不影响，备份和迁移也更清晰

镜像变体（按需替换 `image`）：

| 镜像标签 | 用途 |
| --- | --- |
| `openlistteam/openlist:v4.2.10` | 基础版 |
| `openlistteam/openlist:v4.2.10-ffmpeg` | 带 ffmpeg，支持缩略图/转码 |
| `openlistteam/openlist:v4.2.10-aria2` | 带 aria2，支持离线下载 |
| `openlistteam/openlist:v4.2.10-aio` | 上述功能全包含 |

## 3. 首次启动与管理员账号

- 浏览器访问 `http://<服务器IP>:5244`，`v4.2.x` 会进入**安装向导**，在页面上直接设置 `admin` 密码（不再自动生成随机密码并打印到日志）
- 也可以先用环境变量初始化：compose 里加 `OPENLIST_ADMIN_PASSWORD=<密码>`，首次启动即创建 `admin`
- 忘记密码时用容器内命令重置：

```bash
# 手动设置密码
docker exec -it openlist ./openlist admin set 'NEW_PASSWORD'

# 或者随机生成一个密码（打印在输出里）
docker exec -it openlist ./openlist admin random
```

## 4. 添加存储

后台 → 存储 → 添加，选择驱动（本地存储 / 对象存储 / 网盘等）。本地存储的关键两项：

| 字段 | 示例值 | 说明 |
| --- | --- | --- |
| 挂载路径 | `/local` | 对外可见的路径前缀，决定它在网站首页出现在哪个目录 |
| 根文件夹路径 | `/data/files` | 容器内路径，必须落在已挂载的卷里 |

注意：**每个存储的挂载路径都会出现在根目录列表中**。所以「哪些内容能匿名看到」最终是由「挂了哪些存储 + 游客权限 + 元信息」三者共同决定的，见下一节。

## 5. 公开文件与私有文件

结论：**支持，而且是公开/私有混用**。但 OpenList 没有「这条存储=公开/私有」这样的开关，实际是三套机制的叠加：

| 机制 | 作用范围 | 用来做 |
| --- | --- | --- |
| 游客用户 `guest` | 全站（不登录的访问者） | 匿名能看什么 → **公开** |
| 元信息 `meta` | 单个路径（可应用到子文件夹） | 密码、可读用户白名单、隐藏 → **私有** |
| 用户账号 | 单个账号 | 给私有目录分配可访问的人 |

### 5.1 全站公开（只读公开站）

后台 → 用户 → `guest`：

- 打开「启用」（`guest` 默认是禁用状态、且无任何权限，必须手动开）
- 基本路径填 `/`（或只填你想公开的目录，如 `/public`）

这样匿名访问就能浏览、下载，但不能上传/删除（权限位全不勾）。

### 5.2 部分公开 + 部分私有（推荐做法）

1. 公开部分：`guest` 启用，基本路径 `/public`；或基本路径 `/` 再按下面给私有目录加锁
2. 私有部分：后台 → 元信息 → 添加，路径填 `/private`，两种做法二选一：
   - **密码**：填访问密码，并勾选 `应用到子文件夹`
   - **可读用户白名单**：在「可读用户」里选中允许访问的账号（`guest` 不在名单里就是拒绝），同样勾 `应用到子文件夹`
3. 需要上传的目录再给「可写用户」白名单，或对完全公开的投放目录勾「开放写入」

### 5.3 全站私有

`guest` 保持禁用即可：所有访问都必须登录。再按人建账号，用「基本路径」把每个人限制在自己的目录下（例如 `base_path = /team-a`），账号密码 + WebDAV 都能用。

### 5.4 用户权限位对照

用户/元信息里的勾选项，底层是一个权限位图（源码 `internal/model/user.go`）：

| 位 | 权限 |
| --- | --- |
| 0 | 查看隐藏文件 |
| 1 | 免密码访问（跳过元信息密码） |
| 2 | 添加离线下载任务 |
| 3 | 新建目录与上传 |
| 4 / 5 / 6 / 7 | 重命名 / 移动 / 复制 / 删除 |
| 8 / 9 | WebDAV 读取 / 管理 |
| 10 / 11 | FTP/SFTP 读取 / 写入 |
| 12 / 13 | 读取压缩包 / 解压 |
| 14 / 15 | 分享 / 自定义分享 ID |

### 5.5 安全注意（容易踩）

- **「隐藏」不等于「私有」**。元信息里的隐藏只影响列表展示，知道路径仍能直链访问，无权限用户甚至能搜到隐藏项。要真私有，用密码或可读用户白名单
- 元信息里的隐藏不要写在根目录 `/` 的 meta 里去隐藏子目录（官方已知问题），要单独对该子目录建一条元信息
- **元信息密码对 WebDAV 不生效**。走 WebDAV 的私有目录必须靠「可读用户白名单 + 账号登录」控制
- 后台 → 设置 → 全局 → **签名所有（Sign all）默认开启**，会给直链加 `sign` 参数。关掉后若站点在公网，理论上可绕过密码访问私有文件，别关
- 直链有效期只对「加了密码的路径」生效；无密码路径的直链永不过期
- 「全局 → 隐藏文件」只是前端不显示，API 列表里仍有，属于装饰性隐藏

## 6. Nginx 反向代理（可选）

```nginx
location / {
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header Range $http_range;
    proxy_set_header If-Range $http_if_range;
    proxy_redirect off;
    proxy_pass http://127.0.0.1:5244;
    proxy_http_version 1.1;
    # 上传大小上限，按需调整
    client_max_body_size 20000m;
}
```

要点：

- 必须透传 `Host`（或 `X-Forwarded-Host`）和 `X-Forwarded-Proto`，OpenList 靠它生成 URL；反代到非标准端口时要带 `域名:端口`
- `Range` / `If-Range` 必须透传，否则大文件断点续传和视频拖动会失败
- 用宝塔等面板时，先删掉默认的静态资源 `location` 规则，并关闭 `proxy_cache`（否则大文件会先被 nginx 缓存导致播放失败）
- 子目录反代（`/openlist`）还要在后台把 `site_url` 配成对应前缀

## 7. 常用命令

```bash
# 启动 / 停止
docker compose up -d
docker compose down

# 查看日志
docker logs -f openlist

# 升级（镜像版本号变了就重新拉取）
docker compose pull && docker compose up -d

# 备份（配置 + 数据库 + 元信息都在 data 里）
tar czf openlist-data-$(date +%F).tar.gz data/
```

## 8. 常见问题

| 现象 | 原因与处理 |
| --- | --- |
| 页面能开但登录不了 / 上传报错 | 宿主机目录属主不是 `1001`，重新 `chown -R 1001:1001 data files` |
| 上传大文件失败（413 / 中断） | 反代 `client_max_body_size` 太小 |
| 上传的文件宿主机没权限读 | 容器 `UMASK` 太严，保持 `022` 或显式指定 `user` |
| 私有目录能被匿名搜到 | 只配了「隐藏」，改成密码或可读用户白名单 |
| WebDAV 能绕过密码进私有目录 | 元信息密码对 WebDAV 不生效，改用可读用户白名单 |
| 直链带 `?sign=...` 打不开 | 「签名所有」被关闭，或直链被转发时丢了参数 |
