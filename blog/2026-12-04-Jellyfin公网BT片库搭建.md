---
slug: jellyfin-public-bt-media-stack
title: 公网 BT 也能搭 Jellyfin 片库：Prowlarr + Sonarr/Radarr + qBittorrent 实战
date: 2026-12-04 23:15
tags: [jellyfin, docker, media, proxy]
---

网上讲 Jellyfin 自动化的文章，几乎都默认你有几个 PT 站。但现实是：很多人一个 PT 账号都没有，只有公网 BT 站。这时候照抄"影音全家桶"教程，会卡在两个地方——索引器挂不上、资源搜不到。

这篇记录我在一台 Debian 13 上、**只用公网 BT 站**搭起 Jellyfin 片库的完整过程：链路怎么设计、代理怎么接、哪些环节必须手动、以及为什么最后没选国产一体化方案。读完你应该能得到一个判断：在没有 PT 的前提下，自动化能到什么程度，哪些事情要接受手动。

{/* truncate */}

## 1. 先说选型：为什么不用 MoviePilot 这类一体化方案

一体化方案（MoviePilot、NAStool 系）在国内很流行，一个容器就把搜索、订阅、下载、整理、刮削全包了，确实省事。但它对"没有 PT"的人来说有两个硬门槛：

| 门槛 | 具体表现 |
| --- | --- |
| 公开站覆盖极窄 | 官方支持清单里的公开站基本是动漫向（Nyaa、ACG.RIP、动漫花园、MiKan、AniBT），综合站只有 TorrentGalaxy 一个，且长期不稳定 |
| 用户认证 | 未通过站点认证时，私有站和公开站都无法维护，维护了也用不了 |

而 Prowlarr 走的是另一条路：它内置了上百个站点的定义（Cardigann/YAML），**公网站和 PT 站一视同仁**，还能挂任意 Torznab/Newznab，配 FlareSolverr 过 Cloudflare。对"只有公网 BT"的场景，Prowlarr 的覆盖面优势是决定性的。

另外还有一条更现实的理由：**以后拿到 PT 邀请时，arr 栈可以平滑升级**——不用重装，只在 Prowlarr 里加 indexer 就行。一体化方案没有这条退路。

所以最终架构是标准 STARR 栈：

```
        ┌─────────────┐
        │  Prowlarr   │ ← 索引器统一管理（公网 BT 站）
        └──────┬──────┘
               │ 自动同步 indexer
     ┌─────────┴─────────┐
┌────▼────┐         ┌────▼────┐
│ Sonarr  │         │ Radarr  │   订阅 + 重命名 + 整理
└────┬────┘         └────┬────┘
     └────────┬──────────┘
        ┌─────▼──────┐
        │qBittorrent │  下载 → /data/torrents
        └─────┬──────┘
              │ 硬链接（秒级入库，不占双份空间）
        ┌─────▼──────┐
        │ /data/media│ → Jellyfin（刮削/播放/转码）
        └────────────┘        └→ Bazarr（中文字幕）
```

## 2. 目录与硬链接约定（这一步错了后面全白搭）

STARR 栈能用得舒服，核心就一条：**下载目录和媒体目录必须在同一个文件系统下，且所有容器看到的路径完全一致**。这样才能用硬链接实现"原子移动"——入库是秒级的，而且做种文件和媒体文件共用同一份数据，不占双倍空间。

```text
/srv/media/                     ← 统一根目录，挂进所有容器为 /data
└── data/
    ├── torrents/               ← qB 下载到这里
    │   ├── movies/
    │   └── tv/
    └── media/                  ← arr 把整理后的媒体放这里
        ├── movies/
        └── tv/
```

:::tip 路径可以换，规则不能换
本文示例把媒体根放在 `/srv/media`；如果你习惯把 compose 放在 `/app/jellyfin`，把宿主机路径换成 `./media`（即 `/app/jellyfin/media`）即可。换位置无所谓，**但下载目录和媒体目录必须落在同一个分区，且每个容器看到的路径必须是同一个 `/data`**。
:::

三个前提，缺一个硬链接就退化成复制：
1. `/srv/media` 必须是 **ext4 / xfs / btrfs** 等支持硬链接的本地文件系统。外挂 NTFS、exFAT、SMB 网络盘一律不行。
2. 下载目录与媒体目录**在同一个分区**，不能跨挂载点。
3. 所有容器对 `/srv/media` 的挂载路径**必须写成 `/data`**，不要这个容器挂 `/downloads`、那个挂 `/media`。

目录权限按运行用户统一（示例用 `1000:1000`，用 `id <你的用户>` 查实际值）：

```bash
sudo mkdir -p /srv/media/data/{torrents/{movies,tv},media/{movies,tv}}
sudo chown -R 1000:1000 /srv/media
sudo chmod -R 775 /srv/media
```

## 3. 代理怎么接：哪些该走，哪些绝对不能走

跨境的只有"索引器和刮削"，**下载流量不要走代理**。BT 走 HTTP 代理是无效的，qBittorrent 的 SOCKS5 代理也只作用于 peer 连接，会明显掉速。

代理生效方式因技术栈而异，这张表是本文最值得抄的部分：

| 组件 | 需要外网 | 生效方式 |
| --- | --- | --- |
| Prowlarr | 是（访问 indexer 站点） | 首选 UI 里 per-indexer 配 proxy；或用 `HTTP_PROXY` 环境变量（.NET 会读） |
| FlareSolverr | 是（Chrome 打开 CF 站点） | `PROXY_URL` / `PROXY_USERNAME` / `PROXY_PASSWORD` |
| Bazarr | 是（字幕站 API） | `HTTP_PROXY` 环境变量 |
| Sonarr / Radarr | **是**（TMDB 元数据、海报） | `HTTP_PROXY` 环境变量，.NET 会读 |
| Jellyfin | **是**（TMDB 元数据、海报） | `HTTP_PROXY` 环境变量，.NET 会读 |
| Seerr | **是**（发现页、搜索全靠 TMDB） | `HTTP_PROXY` 环境变量，**axios 会读，配了就生效** |
| qBittorrent | **不要** | BT 不走 HTTP 代理 |

关于 Seerr 有个我一开始判断错的地方，值得写清楚：Node 应用确实不读 `HTTP_PROXY` 的原生 `fetch`，但 Seerr 的 TMDB 请求走的是 **axios**，axios 默认会读 `HTTP_PROXY`/`HTTPS_PROXY` 环境变量。所以给它配代理是有效的——不配的话表现是**打开 Discover / 搜索页直接 500**，日志里是 `connect ETIMEDOUT 185.199.x.x`。

实测对比（同一台机器，api.themoviedb.org）：

| 容器 | 配代理前 | 配代理后 |
| --- | --- | --- |
| Prowlarr / Bazarr | 401（通） | 401（通） |
| Sonarr | 000（不通） | 401（通） |
| Radarr | 000（不通） | 401（通） |
| Jellyfin | 000（不通） | 401（通） |
| Seerr | 超时，发现页 500 | 发现页 20 条结果 |

注意：`image.tmdb.org`（海报图床）和 `skyhook.sonarr.tv` 在国内通常**能直连**，只有 `api.themoviedb.org` 被卡——所以才会出现"有海报但搜不到片"或"能追剧但电影加不进来"这种半通不通的状态。

### 3.1 代理主机是局域网地址，先确认它能被访问

代理跑在另一台机器上（例如 Clash Verge 的混合端口 `7890`），容器要访问 `<PROXY_HOST>:7890`，必须先放开两处：

1. Clash Verge → 设置 → 打开 **允许局域网连接**（Allow LAN），否则只监听 `127.0.0.1`，外部连不上。
2. 代理所在机器的防火墙放行 `7890`（macOS 首次会弹"是否允许接受传入连接"，要点允许）。

先在 Debian 上验证通路，再去改 compose：

```bash
curl -x http://<PROXY_HOST>:7890 -I --max-time 10 https://www.google.com
# 期望 HTTP/2 200；超时或 connection refused 就是上面的开关没开
```

### 3.2 `NO_PROXY` 必须写全，否则容器之间互访也会走代理

这是最容易踩的坑：给 Prowlarr 配了全局代理后，它调用同网络的 `flaresolverr`、`sonarr` 也会绕一圈代理，轻则变慢重则直接失败。

```bash
NO_PROXY=localhost,127.0.0.1,sonarr,radarr,qbittorrent,jellyfin,seerr,flaresolverr,192.168.0.0/16
```

容器名和局域网段都要列进去。

### 3.3 拉镜像本身也可能需要代理

`ghcr.io` 在国内经常拉不动（FlareSolverr、Seerr 都在上面）。给 Docker daemon 配代理：

```bash
sudo mkdir -p /etc/systemd/system/docker.service.d
sudo tee /etc/systemd/system/docker.service.d/http-proxy.conf <<'EOF'
[Service]
Environment="HTTP_PROXY=http://<PROXY_HOST>:7890"
Environment="HTTPS_PROXY=http://<PROXY_HOST>:7890"
Environment="NO_PROXY=localhost,127.0.0.1,192.168.0.0/16"
EOF
sudo systemctl daemon-reload && sudo systemctl restart docker
```

注意：daemon 代理会影响所有容器创建，但**不影响容器内进程的网络**——容器内的代理还是要靠上面的环境变量。

### 3.4 BT 下载器不能走 HTTP 代理，但可以走 SOCKS5

BT 流量没法走 HTTP 代理，所以「给所有容器配 `HTTP_PROXY`」这条路对 qBittorrent 无效。但如果你直连很慢、而代理那边很快，可以让 qBittorrent 用 **SOCKS5** 把 peer 连接转发出去：

| 项 | 值 |
| --- | --- |
| 代理类型 | SOCKS5 |
| 主机 / 端口 | Clash 的混合端口（HTTP 和 SOCKS5 共用，通常是 `7890`） |
| 对等连接使用代理 | 开 |
| 通过代理进行主机名查找 | 开 |
| 其它（WebUI / RSS） | 关 |

API 设置时注意 **`proxy_type` 的取值大小写敏感**，必须写 `SOCKS5`，写 `socks5` 会被静默忽略（返回成功但值仍是 `None`）：

```bash
curl -b cookies.txt -X POST http://<SERVER_IP>:8080/api/v2/app/setPreferences \
  --data-urlencode 'json={"proxy_type":"SOCKS5","proxy_ip":"<PROXY_HOST>","proxy_port":7890,"proxy_peer_connections":true,"proxy_hostname_lookup":true,"proxy_misc":false,"proxy_rss":false}'
```

代价要清楚：**DHT 和 UDP tracker 会失效**（SOCKS5 只转 TCP），P2P 流量会全部压到代理链路上。实测同一台机器：直连 0.1–0.2 MB/s，走 SOCKS5 后 0.5–0.8 MB/s，提升了 4–8 倍，但仍不是满速。想彻底解决，最好的办法还是让服务器本身有一条快的直连链路。

先量一下自己的真实带宽，再决定要不要折腾：

```bash
# 直连 vs 走代理，各测 20 秒
curl -s -o /dev/null -m 20 -w "直连: %{speed_download} B/s\n" "https://speed.cloudflare.com/__down?bytes=50000000"
curl -s -o /dev/null -m 20 -x http://<PROXY_HOST>:7890 -w "代理: %{speed_download} B/s\n" "https://speed.cloudflare.com/__down?bytes=50000000"
```

## 4. docker-compose.yml

目录结构如下，每个服务一个数据目录，方便备份和迁移：

```text
/srv/app/
├── docker-compose.yml
├── qbittorrent/config/
├── prowlarr/config/
├── sonarr/config/
├── radarr/config/
├── bazarr/config/
├── jellyfin/{config,cache}/
└── seerr/config/
```

```yaml
x-lsio-env: &lsio-env
  TZ: Asia/Shanghai
  PUID: 1000
  PGID: 1000
  UMASK: "002"

# 需要外网的服务：LSIO 环境 + 代理合成为一个锚点
# 172.16.0.0/12 是 docker 内网段，必须排除，否则容器互访也走代理
x-lsio-proxy-env: &lsio-proxy-env
  TZ: Asia/Shanghai
  PUID: 1000
  PGID: 1000
  UMASK: "002"
  HTTP_PROXY: http://<PROXY_HOST>:7890
  HTTPS_PROXY: http://<PROXY_HOST>:7890
  NO_PROXY: localhost,127.0.0.1,sonarr,radarr,qbittorrent,jellyfin,seerr,flaresolverr,prowlarr,homepage,bazarr,dmhy.org,share.dmhy.org,192.168.0.0/16,172.16.0.0/12

networks:
  media-net:
    driver: bridge

services:
  # ---------- 下载器 ----------
  qbittorrent:
    image: linuxserver/qbittorrent:latest
    container_name: qbittorrent
    restart: unless-stopped
    environment:
      <<: *lsio-env
      WEBUI_PORT: 8080
      TORRENTING_PORT: 6881
    volumes:
      - ./qbittorrent/config:/config
      - /srv/media:/data
    ports:
      - "8080:8080"
      - "6881:6881"
      - "6881:6881/udp"
    networks: [media-net]
    # 种子多时给它时间正常写盘退出
    stop_grace_period: 30s

  # ---------- 索引器管理 ----------
  prowlarr:
    image: linuxserver/prowlarr:latest
    container_name: prowlarr
    restart: unless-stopped
    environment:
      <<: *lsio-proxy-env
    volumes:
      - ./prowlarr/config:/config
    ports:
      - "9696:9696"
    networks: [media-net]
    depends_on: [flaresolverr]

  # ---------- Cloudflare 绕过 ----------
  # 只在 media-net 内部使用，不发布端口
  flaresolverr:
    image: ghcr.io/flaresolverr/flaresolverr:latest
    container_name: flaresolverr
    restart: unless-stopped
    environment:
      LOG_LEVEL: info
      TZ: Asia/Shanghai
      PROXY_URL: http://<PROXY_HOST>:7890
    networks: [media-net]

  # ---------- 订阅与整理 ----------
  sonarr:
    image: linuxserver/sonarr:latest
    container_name: sonarr
    restart: unless-stopped
    environment:
      <<: *lsio-proxy-env
    volumes:
      - ./sonarr/config:/config
      - /srv/media:/data
    ports:
      - "8989:8989"
    networks: [media-net]

  radarr:
    image: linuxserver/radarr:latest
    container_name: radarr
    restart: unless-stopped
    environment:
      <<: *lsio-proxy-env
    volumes:
      - ./radarr/config:/config
      - /srv/media:/data
    ports:
      - "7878:7878"
    networks: [media-net]

  # ---------- 字幕 ----------
  bazarr:
    image: linuxserver/bazarr:latest
    container_name: bazarr
    restart: unless-stopped
    environment:
      <<: *lsio-proxy-env
    volumes:
      - ./bazarr/config:/config
    ports:
      - "6767:6767"
    networks: [media-net]

  # ---------- 媒体服务器 ----------
  jellyfin:
    image: jellyfin/jellyfin:10
    container_name: jellyfin
    restart: unless-stopped
    # 官方镜像不用 PUID/PGID，直接指定运行用户
    user: "1000:1000"
    environment:
      TZ: Asia/Shanghai
      JELLYFIN_PublishedServerUrl: http://<SERVER_IP>:8096
      # TMDB 元数据/海报要出网，内网段必须排除
      HTTP_PROXY: http://<PROXY_HOST>:7890
      HTTPS_PROXY: http://<PROXY_HOST>:7890
      NO_PROXY: localhost,127.0.0.1,sonarr,radarr,qbittorrent,jellyfin,seerr,flaresolverr,prowlarr,homepage,bazarr,dmhy.org,share.dmhy.org,192.168.0.0/16,172.16.0.0/12
    volumes:
      - ./jellyfin/config:/config
      - ./jellyfin/cache:/cache
      - /srv/media/data/media:/media:ro
    ports:
      - "8096:8096"
      - "7359:7359/udp"
    # Intel/AMD 核显硬解：映射 DRI 设备 + 补 render/video 组
    # 组 ID 用 getent group render / getent group video 查（Debian 上通常 992 / 44）
    devices:
      - /dev/dri:/dev/dri
    group_add:
      - "992"
      - "44"
    networks: [media-net]

  # ---------- 请求入口（可选） ----------
  seerr:
    image: ghcr.io/seerr-team/seerr:latest
    container_name: seerr
    init: true
    restart: unless-stopped
    environment:
      TZ: Asia/Shanghai
      PORT: 5055
      LOG_LEVEL: info
      # Seerr 的 TMDB 请求走 axios，会读这两个变量
      HTTP_PROXY: http://<PROXY_HOST>:7890
      HTTPS_PROXY: http://<PROXY_HOST>:7890
      NO_PROXY: localhost,127.0.0.1,sonarr,radarr,qbittorrent,jellyfin,seerr,flaresolverr,prowlarr,homepage,bazarr,dmhy.org,share.dmhy.org,192.168.0.0/16,172.16.0.0/12
    volumes:
      - ./seerr/config:/app/config
    ports:
      - "5055:5055"
    networks: [media-net]

  # ---------- 聚合面板 ----------
  homepage:
    image: gethomepage/homepage:latest
    container_name: homepage
    restart: unless-stopped
    user: "1000:1000"
    environment:
      TZ: Asia/Shanghai
      # 不配这个，用 IP:端口 访问会被拒（403）
      HOMEPAGE_ALLOWED_HOSTS: "<SERVER_IP>:3000,localhost:3000,127.0.0.1:3000"
    volumes:
      - ./homepage/config:/app/config
      # 想显示容器启停状态就得挂 socket
      - /var/run/docker.sock:/var/run/docker.sock:ro
    ports:
      - "3000:3000"
    # 读 docker.sock 需要宿主机 docker 组的 gid：getent group docker
    group_add:
      - "989"
    networks: [media-net]
```

几个刻意的选择：

- **不使用 `latest` 是为了省事，但生产上建议固定版本**。arr 系和 qB 的大版本升级偶尔会带破坏性变更（qB 4.x → 5.x 的 WebUI 行为就变过），更新前先看 release notes。
- **`UMASK: "002"`**（不是默认的 022）：保证几个容器创建的目录和文件对同组可写，否则 Sonarr 写不进 qB 建的目录。
- **FlareSolverr 不发布端口**：只有 Prowlarr 需要它，同一 network 内用 `http://flaresolverr:8191` 就够了，少一个对外攻击面。
- **镜像源用 Docker Hub 的 `linuxserver/*`，而不是 `lscr.io`**：两者是同一套镜像，但 `lscr.io` 是跳转到 ghcr 的转发域名，走代理时容易 TLS 报 EOF；`linuxserver/*` 走 Docker Hub，国内有镜像加速，反而更快更稳。ghcr 上的两个（FlareSolverr、Seerr）只能走代理拉。
- **Jellyfin 的 `/media` 只读挂载**：避免媒体库服务误改/误删文件。

启动：

```bash
cd /srv/app
sudo docker compose up -d
sudo docker compose ps
```

## 5. 初始化顺序（顺序错了会互相打架）

**Prowlarr → Sonarr/Radarr → qBittorrent → Jellyfin → Bazarr → Seerr**

### 5.1 qBittorrent

首次启动的临时密码在容器日志里：

```bash
sudo docker logs qbittorrent 2>&1 | grep -i "password"
```

登录 `http://<SERVER_IP>:8080`，立刻改账号密码（不改的话每次重启都会重新生成）。

然后建分类和下载路径，这一步决定了后面的自动化能不能跑通：

| 分类 | 保存路径 |
| --- | --- |
| `movies` | `/data/torrents/movies` |
| `tv` | `/data/torrents/tv` |

**必须改掉默认保存路径**。LinuxServer.io 的 qBittorrent 镜像默认 `save_path=/downloads`，而这个路径在容器里根本没挂载——看着在下载，文件其实写进了容器可写层，arr 永远找不到，最后表现为"下载完成但不入库"甚至磁盘悄悄爆掉。改成 `/data/torrents`：

```bash
curl -b cookies.txt -X POST http://<SERVER_IP>:8080/api/v2/app/setPreferences \
  --data-urlencode 'json={"save_path":"/data/torrents","temp_path":"/data/torrents/incomplete"}'
```

顺便确认一下分类路径也指向 `/data/torrents/*`，而不是 `/downloads/*`。

### 5.2 Prowlarr

`Settings → Indexers` 里有两个关键配置：

1. **加 FlareSolverr**：`Indexers → Add Indexer → FlareSolverr`，URL 填 `http://flaresolverr:8191`，起个 Tag 名（如 `cf`）。之后凡是打不开的 indexer，把它的 tag 设为 `cf` 即可。
2. **加 Proxy**（如果不想用容器级环境变量）：`Indexers → Add Indexer Proxy`，填 `http://<PROXY_HOST>:7890`，再在 indexer 上勾选。

然后 `Settings → Apps` 里加 Sonarr 和 Radarr，填容器内地址和 API Key：

| App | Prowlarr Server | Prowlarr Server URL |
| --- | --- | --- |
| Sonarr | `http://sonarr:8989` | 对应 API Key |
| Radarr | `http://radarr:7878` | 对应 API Key |

配好之后，你在这里加的任何 indexer 都会自动同步到两个 arr，不用分别在 Sonarr/Radarr 里再配一遍——这就是 Prowlarr 存在的全部意义。

### 5.3 Sonarr / Radarr

只做三件事：

1. **Root Folder** 设为 `/data/media/tv` 和 `/data/media/movies`（不是 `/data/torrents`）。
2. **Download Client** 加 qBittorrent：主机 `qbittorrent`、端口 `8080`、分类填 `tv`/`movies`。
3. **质量配置**：这一步公网 BT 场景比 PT 场景重要得多。公网站命名混乱，建议至少做三件事：
   - 设定最高分辨率和体积上限（避免下到 40G 的 Remux 塞满盘）
   - 关掉 `Repack/Proper` 之外不必要的自动升级，减少重复下载
   - 开启 `Failed Download Handling`，死种自动拉黑并重试

### 5.4 Jellyfin

访问 `http://<SERVER_IP>:8096` 走初始化向导，添加媒体库时容器内路径填 `/media/movies`、`/media/tv`。

建立媒体库只是第一步，**还要保证"新片进来自动被发现"**，否则会出现"下载完成了但 Jellyfin 里没有"这个经典问题。两个开关都要开：

1. **媒体库 → 高级 → 启用实时监控**（`EnableRealtimeMonitor`）。开了之后日志里能看到 `LibraryMonitor: Watching directory /media/movies`。
2. **在 Radarr/Sonarr 里加 Jellyfin 通知**：设置 → Connect → 类型选 **MediaBrowser**（不是 "Emby"、也不是 "Jellyfin"，arr 里这个类型就叫 MediaBrowser），填 Jellyfin 地址和 API Key，勾上"导入/升级/重命名时"触发。这样每次入库 arr 会主动推一次库更新。

如果海报/简介拉不出来，通常是 TMDB 访问问题，先给容器加代理环境变量重启。中文内容识别可以配合 MetaTube 等刮削插件，或在库设置里固定中文元数据语言。

### 5.5 Bazarr

字幕是最容易卡住的一环，因为它串了三个独立条件：**能看见视频文件**、**有语言配置**、**有可用的字幕源账号**。缺任何一个都不会有字幕。

#### 1) 必须挂载媒体目录

Bazarr 要把 `.srt` 写到视频旁边，所以容器必须能看到媒体目录，而且**路径要和 arr 一致**：

```yaml
    volumes:
      - ./bazarr/config:/config
      - ./media:/data          # 少了这行会报 OSError / "Path mapping issue?"
```

没挂载时现象很迷惑：Bazarr 能连上 Radarr、能看到电影列表、点了搜索也不报错，但日志里是 `OSError`，字幕永远下不下来。

#### 2) 必须建语言配置并挂到影片上

Bazarr 用「语言配置（Languages Profile）」表达"我要什么语言"。没有配置时它认为**什么都不缺**，所以永远不搜。

想看中英双语就**在一个配置里加两个语言条目**（中文 + 英文），Bazarr 会分别下载两份文件：

```
Dune (2021) [1080p] [BluRay].zh.srt
Dune (2021) [1080p] [BluRay].en.srt
```

新加的语言要先"启用"才会出现在配置的语言下拉里：`设置 → 语言 → Selection → Languages Filter` 里加上该语言并保存。只加在配置里但没启用，下拉框里根本选不到它。

每个语言还可以设「字幕类型」：

| 类型 | 含义 | 说明 |
| --- | --- | --- |
| Normal or hearing-impaired | 常规或听障版都可以 | **推荐** |
| Hearing-impaired required | 只要听障版 | — |
| Non-HI only | 只要常规版，排除听障版 | ⚠️ 慎用：如果该片只有听障版，Bazarr 会认为一直缺，反复重下 |
| Forced (foreign part only) | 只要强制字幕 | 只翻译外语片段 |

:::caution 配置编辑有两层保存
编辑语言配置的弹窗点 **Confirm** 只是提交到页面状态，**还要再点页面顶部的 `Save`** 才会真正写库。只点 Confirm 会出现"界面看着改好了、重启后全没了"的假象。
:::

配置好后可以用这个接口批量挂载并**触发重算**（只改数据库不调这个接口，界面会一直显示"不缺字幕"）：

```bash
curl -X POST -H "X-API-KEY: <BAZARR_KEY>" -H "Content-Type: application/x-www-form-urlencoded" \
  -d "radarrid=3&radarrid=4&profileid=1&profileid=1" \
  http://<SERVER_IP>:6767/api/movies
```

#### 3) 字幕源：中文字幕基本都要账号

| 字幕源 | 需要什么 | 实测 |
| --- | --- | --- |
| **Assrt（伪射手）** | API Token（assrt.net 个人中心获取） | ✅ 可用，中文字幕最全，**有限速（如 5 次/分钟）** |
| **OpenSubtitles.com** | 用户名 + 密码（免费注册） | ✅ 可用，需填 `username`/`password`，不接受 JWT |
| Subdl | 免费 API Key | 待填 |
| Subf2m | 无账号，但需绕过防爬 | ⚠️ 内置爬取常失败，手动抓可行 |
| Zimuku（字幕库） | **AntiCaptcha 付费 key** | ❌ 无 key 直接报 `AntiCaptcha key not given` |
| Embedded Subtitles | 无 | 仅提取片源自带字幕，多数 rip 没有 |

配置写在 `config/config/config.yaml`：

```yaml
assrt:
  token: '<ASSRT_TOKEN>'
opensubtitlescom:
  username: '<USER>'
  password: '<PASS>'
```

#### 4) 验证字幕真的下来了

```bash
# 触发搜索
curl -X PATCH -H "X-API-KEY: <BAZARR_KEY>" \
  "http://<SERVER_IP>:6767/api/movies?radarrid=3&action=search-missing"

# 看结果：missing 变空、subs 里出现条目
curl -s -H "X-API-KEY: <BAZARR_KEY>" http://<SERVER_IP>:6767/api/movies \
  | jq '.data[] | {title, missing: [.missing_subtitles[].code2], subs: [.subtitles[].path]}'
```

字幕落到磁盘后，Jellyfin 扫描一下就会识别成 `Chinese - SUBRIP - 外部`，播放器里可以直接选。

#### 5) 其它实测细节

- **Bazarr 的 `POST /api/system/settings` 接口不落盘**。调它返回 200，但配置没写进 `config/config/config.yaml`，重启后照旧是空的。想批量配置就停容器直接改 yaml，再启动。
- **语言启用状态不接受写库**：直接改 `table_settings_languages` 重启会被回滚；`/api/system/languages/profiles` 是只读接口。语言配置只能在 UI 里建。
- **Bazarr 的登录认证只有 `basic` 真正生效**。设成 `auth.type: form` 后首页仍然 200 直接进；改成 `basic` 才会 401。而且 `basic` 只拦 UI，`X-API-KEY` 的接口调用不受影响。
- 验证对接是否通，别只看设置页：日志里出现 `SignalR client for Sonarr is connected` 才是真的连上了。

### 5.6 Seerr（可选）

只有当你要让家人自己点单时才需要。填 Jellyfin 地址 + API Key，再填 Sonarr/Radarr。注意地址必须写容器名（`http://sonarr:8989`），写 `localhost` 一定失败。

用 API 自动化初始化时会踩两个坑：

- `POST /api/v1/auth/jellyfin` 的 body 里 **`urlBase` 必须显式给空字符串**。不给的话内部拼出的 URL 会变成 `http://jellyfin:8096undefined`，接口返回 `404 INVALID_URL`，看着像连不上 Jellyfin，其实是 URL 拼错。
- Seerr **初始化完成后再传 `hostname` 会报 `Jellyfin hostname already configured`**。二次登录只传 `username` / `password` 就行。
- 第一次用 Jellyfin **管理员**账号登录时，Seerr 会自动把该用户创建为拥有者（Admin），不需要单独设密码。

### 5.7 建议全栈统一一组账号

qBittorrent、Sonarr、Radarr、Jellyfin、Bazarr、Seerr 各有一套账号体系，分散管理很容易忘。建议全部统一成同一个用户名/密码：

| 服务 | 在哪改 |
| --- | --- |
| qBittorrent | 设置 → WebUI → 用户名/密码 |
| Sonarr / Radarr | 设置 → General → Authentication 选 `Forms`，填用户名密码 |
| Jellyfin | 控制台 → 用户 → 编辑该用户 |
| Bazarr | `config/config/config.yaml` 的 `auth` 段，`type: basic`，密码填 MD5 |
| Seerr | 由 Jellyfin 管理员账号自动创建，无需单独设 |

注意两点：Sonarr/Radarr 开启 Forms 认证后，**API Key 通路不受影响**，Prowlarr 的同步和 Bazarr/Seerr 的对接照常工作；qBittorrent 的密码如果用 API 设置，记得同时传 `web_ui_username`，否则只改密码不改用户名。

## 6. 公网站该挂哪些：优先级比数量重要

Prowlarr 加站点时别贪多，公网站的可用性波动很大，挂一堆死站只会拖慢每次搜索。建议按这个优先级：

| 站点 | 实测结果（2026-12，单机实测） | 说明 |
| --- | --- | --- |
| **Knaben** | ✅ 可用，搜到 99+ 条 | 聚合搜索站，覆盖面最广，冷门资源靠它兜底，优先级放最高 |
| **The Pirate Bay** | ✅ 可用，搜到 100 条 | 综合站，老片新片都有 |
| **YTS** | ✅ 可用，搜到 24 条 | 电影 1080p/2160p，体积小、命名规范，arr 解析成功率最高 |
| **Nyaa.si** | ✅ 可用，搜到 75 条 | 动漫主力 |
| **Mikan** | ✅ 可用，搜到 1000 条 | 蜜柑计划，中文番剧资源 |
| **dmhy** | ✅ 可用，搜到 80 条 | 动漫花园，**国内直连可用，必须从代理里排除** |
| TorrentProject | ✅ 可访问 | 兜底站 |
| 1337x | ❌ 不通 | 直连与代理均失败 |
| EZTV | ❌ 不通 | 直连返回 451（地区封锁），代理也连不上 |
| TorrentGalaxy | ❌ 不通 | 站已长期不稳定 |
| LimeTorrents / Kickass / acg.rip | ❌ 不通 | 域名失效或封锁 |

上表是**实测结果**，不是"推荐清单"。公网 BT 站的生死以月为单位变化，用之前自己验一遍，别照抄。

两点必须提醒：

1. **本文不保证这些站当前可用**。公网 BT 站的生死是以月为单位的（RARBG 2023 年关闭、Zooqle/SolidTorrents 已停），所以别把站点清单当成固定配置抄，用之前自己验一遍：Prowlarr 里 `Test` 一下，红色就去掉。
2. **国产电影/国产剧在公网上几乎没有可自动化的索引源**。这是这条路线的天花板，下一节展开。

## 7. 接受现实：公网 BT 能做到什么程度

搭完之后我的实际体验，按自动化程度分三档：

| 内容类型 | 自动化程度 | 说明 |
| --- | --- | --- |
| 美剧 | 高 | EZTV + Sonarr 订阅，新集自动下、自动整理，基本不用管 |
| 欧美电影 | 中高 | YTS 覆盖主流片，冷门片和艺术片经常搜不到 |
| 动漫 | 高 | Nyaa/动漫花园资源充足，命名也相对规范 |
| 国产电影/国产剧 | 低 | 公网基本没有可用索引，只能手动找磁力丢给 qB |

国产内容这一块，实际做法是：手动从影视站/磁力站拿到磁力链接 → 在 qB 里手动添加 → 指定分类为 `movies`/`tv` → arr 检测到下载完成后的文件仍会自动整理和重命名。**半自动，但不能完全没人管**。

另外两个公网 BT 特有的问题，提前接受比事后 debug 好：

- **死种**：热门新片没问题，两三年前的冷门片大概率 0 个种子。arr 的 `Failed Download Handling` 会拉黑重试，但重试也只是换一个死种。
- **假种和打包恶意文件**：公网站的种子不审核，`.exe`、`.scr`、伪装成视频的可执行文件都出现过。qB 里建议开启文件类型过滤，arr 的导入目录单独隔离，别和任何重要数据同盘。

## 8. 聚合面板：Homepage 一页看全部

服务一多（我这里 9 个容器），每天在 7 个端口之间切来切去很烦。`Homepage` 把这些聚到一个页面，而且不是单纯的"书签墙"——每个卡片下面是**实时数据**：Sonarr 有几部在追、qB 现在的上下行、Jellyfin 有多少部片子、容器是否在跑。

### 8.1 目录与四个配置文件

```text
homepage/config/
├── settings.yaml    # 标题、主题、分组布局
├── widgets.yaml     # 顶部：CPU/内存/磁盘/搜索/时间
├── services.yaml    # 核心：每个服务一张卡 + 数据组件
├── bookmarks.yaml   # 外链书签（TRaSH Guides、官方文档）
└── docker.yaml      # docker socket，用于容器状态
```

`settings.yaml`：

```yaml
title: 家庭媒体中心
language: zh-CN
theme: dark
layout:
  媒体中心:
    style: row
    columns: 2
  订阅与索引:
    style: row
    columns: 3
```

`docker.yaml`（`media-docker` 是自定义的服务器名，在 services 里引用）：

```yaml
media-docker:
  socket: /var/run/docker.sock
```

`services.yaml` 的关键是 **widget 里的 `url` 用容器名、卡片上的 `href` 用宿主机地址**，两者不能混：

```yaml
- 订阅与索引:
    - Sonarr:
        icon: sonarr.png
        href: http://<SERVER_IP>:8989      # 浏览器点进去用的
        server: media-docker               # 引用 docker.yaml，显示启停状态
        container: sonarr
        widget:
          type: sonarr
          url: http://sonarr:8989          # 面板自己取数据用的（容器内网）
          key: <SONARR_API_KEY>
```

各服务 widget 需要的凭据：

| Widget | 需要什么 | 在哪拿 |
| --- | --- | --- |
| `sonarr` / `radarr` / `prowlarr` / `bazarr` | API Key | 各服务 设置 → General → API Key |
| `jellyfin` | API Key（**固定值**） | 控制台 → API 密钥 → 新建 |
| `qbittorrent` | 用户名 + 密码 | 就是 WebUI 的登录账号 |
| `overseerr` | API Key | Seerr 设置 → 常规里的 API Key |

### 8.2 三个必踩的坑

1. **不配 `HOMEPAGE_ALLOWED_HOSTS` 会直接被拒**。Homepage 会校验 Host 头，用 `http://192.168.x.x:3000` 访问会返回 403，必须把 `IP:端口` 写进这个环境变量。
2. **容器状态读不到 = docker 组权限问题**。挂载 `/var/run/docker.sock` 后还要让容器进程属于宿主机 docker 组：
   ```bash
   getent group docker   # 比如 docker:x:989:
   ```
   然后在 compose 里加 `group_add: ["989"]`。不配的话卡片上不会显示容器状态，但也不报错，很容易以为是自己写错了。
3. **Jellyfin 的 API Key 和 arr 的不一样**，它不能随便篡改，必须在控制台单独建一个，且建出来是固定值（不会像 arr 那样可重新生成）。

### 8.3 验证面板是否真的取到数据

别只看"页面能打开"——widget 是浏览器异步请求的，页面 200 不代表数据通。直接进容器测各服务 API：

```bash
docker exec homepage node -e '
  fetch("http://sonarr:8989/api/v3/system/status?apikey=<KEY>").then(r=>console.log("sonarr",r.status));
  fetch("http://qbittorrent:8080/api/v2/app/version").then(r=>console.log("qb",r.status));
'
```

全部 200 才说明面板能取到数据。

## 9. 踩坑记录

**1. `docker compose up` 报 `connection refused` 连不上代理**
Clash Verge 没开「允许局域网连接」。容器访问 `<PROXY_HOST>:7890` 时，代理只监听 `127.0.0.1`，必然拒绝。

**2. Prowlarr 测试 indexer 全部超时**
`NO_PROXY` 里漏了容器名或内网段，导致 Prowlarr → FlareSolverr 走代理绕一圈。也可能是 FlareSolverr 的 `PROXY_URL` 没配，Chrome 打不开需用 CF 的站。

**3. 下载完成但 Sonarr 提示 "No files found are eligible for import"**
九成是路径问题：qB 里保存路径写成了 `/downloads`，而 arr 里配的是 `/data/torrents`。检查三个容器对宿主机目录的挂载路径是否完全一致。

**4. 入库很慢，且磁盘用量翻倍**
硬链接没生效，退化成了复制。用 inode 验证：

```bash
ls -li /srv/media/data/torrents/movies/xxx.mkv /srv/media/data/media/movies/xxx/xxx.mkv
```

两个文件 inode 相同、链接数为 2 才算成功。不同 inode 就是跨了文件系统（比如媒体目录挂的是 NTFS 外置盘）。

**5. qBittorrent 通过域名或反代访问时报 401/403**
qB 4.6 之后有 Host 头校验，需要在「设置 → WebUI → 验证」里把访问用的域名/IP 加入白名单，或者关掉 Host header 校验（仅内网时）。

**6. `ghcr.io` 镜像拉取卡住**
见 3.3 节，给 Docker daemon 配代理。顺带一提：`lscr.io` 是 ghcr 的转发域名，走代理常报 `EOF`，直接用 Docker Hub 的 `linuxserver/*` 更快。

**7. 国内站（dmhy 等）挂上代理后反而不通**
代理是出国的，国内站走代理会失败。把域名加进 `NO_PROXY`：`share.dmhy.org,dmhy.org`。判断方法很直接——在容器里分别用直连和代理 curl 一次，谁通用谁：

```bash
docker exec prowlarr sh -c 'curl -s -o /dev/null -w "proxy=%{http_code}\n" https://share.dmhy.org/'
docker exec prowlarr sh -c 'NO_PROXY=* curl -s -o /dev/null -w "direct=%{http_code}\n" https://share.dmhy.org/'
```

**8. Prowlarr 的 `/api/v1/indexer/test` 返回空对象 `{}`**
别拿它当验收标准，这个版本的接口返回空。真正的验算是**发一次真实搜索**，有结果才算通：

```bash
curl -s -H "X-Api-Key: <PROWLARR_KEY>" \
  "http://<SERVER_IP>:9696/api/v1/search?query=matrix&indexerIds=1&type=search" | jq length
```

**9. Jellyfin 10.11 用 API 初始化时 `POST /Startup/User` 一直 404**
10.11 的响应体里 `StartupWizardCompleted` 一旦为 true，向导接口就全部关闭；而且 `POST /Startup/User` **只能修改已有用户，不能创建**。正确顺序是：

1. `GET /Startup/User`（这一步才会触发内部初始化，自动生成首个用户）
2. `POST /Startup/User` 改成你要的账号密码
3. `POST /Startup/Configuration` 设语言/地区
4. `POST /Startup/RemoteAccess`
5. 最后才 `POST /Startup/Complete`

顺序错了一次也不用重装：停容器，把 `config/config/system.xml` 里的 `<IsStartupWizardCompleted>` 改回 `false`，重启重来即可。

**10. 核显硬解是否真的生效，别只看开关**
容器里根本没有 `ffmpeg` 在 PATH 上，要用镜像自带的那个路径实测：

```bash
docker exec jellyfin /usr/lib/jellyfin-ffmpeg/ffmpeg -hide_banner -loglevel error \
  -f lavfi -i testsrc=duration=2:size=1280x720:rate=30 -c:v h264_qsv -f null - && echo QSV_ENCODE_OK
```

打印 `QSV_ENCODE_OK` 且没有 `libva` 报错，才算真的能硬编。

**11. Seerr 打开发现页 / 搜索页直接 500**
不是 Seerr 坏了，是**它拿不到 TMDB**。日志里会出现 `connect ETIMEDOUT 185.199.x.x`（GitHub）或 TMDB 相关超时。给 seerr 容器加 `HTTP_PROXY`/`HTTPS_PROXY` 即可——Seerr 用 axios，会读这两个变量。验证方法：

```bash
docker exec seerr node -e 'fetch("https://api.themoviedb.org/3/configuration").then(r=>console.log(r.status)).catch(e=>console.log(e.message))'
# 注意：这行测的是 Node 原生 fetch，它不读代理变量，报错属正常
# 真正的验证是登录后调 /api/v1/discover/movies，看返回的 results 数量
```

**12. 只配了部分容器的代理，表现为"半通不通"**
`api.themoviedb.org` 被卡，但 `image.tmdb.org`（海报）和 `skyhook.sonarr.tv`（剧集元数据）在不少网络下能直连。于是会出现"剧集能追、电影加不进来""有海报但搜不到片"这类怪现象。排查时**逐个容器**测同一批域名，别只测一台：

```bash
for c in sonarr radarr jellyfin prowlarr bazarr; do
  echo -n "$c: "
  docker exec $c sh -c 'curl -s -o /dev/null -m 8 -w "tmdb=%{http_code}
" https://api.themoviedb.org/3/configuration'
done
# 401 = 通（缺 API Key）；000 = 不通（没配置代理或代理没生效）
```

**13. Radarr 报 `No download client is available`，请求全部卡住**
Prowlarr 把 indexer 同步给 arr，**不等于** arr 配好了下载器——这是两件事。表现是搜索能搜到、也"抓取"了，但没有客户端接收，条目全堆在队列里报错。务必确认两侧都加了 qBittorrent：

```bash
curl -s -H "X-Api-Key: <RADARR_KEY>" http://<SERVER_IP>:7878/api/v3/downloadclient | jq length
curl -s -H "X-Api-Key: <SONARR_KEY>" http://<SERVER_IP>:8989/api/v3/downloadclient | jq length
# 返回 0 就是没配
```

**14. 质量配置允许 Remux 且无体积上限，抓到 30GB+ 的巨无霸**
默认的 `HD-1080p` 配置里 `Remux-1080p` 是勾选的，且没有体积上限。在慢速链路上这是致命的——34GB 的 REMUX 以 200 KB/s 下要两天。建议单独建一个精简配置，只留 `WEBDL/WEBRip/Bluray` 的 1080p（可选 720p 兜底），把 `Remux` 和 `2160p` 全部取消勾选。

改完记得**批量应用**到已有影片（Movie Editor → 全选 → Quality Profile），否则老条目还在用旧配置：

```bash
curl -X PUT -H "X-Api-Key: <RADARR_KEY>" -H "Content-Type: application/json" \
  -d '{"movieIds":[1,2,3],"qualityProfileId":<新配置ID>}' \
  http://<SERVER_IP>:7878/api/v3/movie/editor
```

**15. 公网 BT 的"下载卡在 0%"是常态**
用 `GET /api/v2/torrents/info` 看 `num_seeds`/`num_complete`。`num_complete=0` 就是死种，换片源即可；只有几个种子时速度上不去是物理上限，不是配置问题。Radarr 的 Failed Download Handling 会在超时后拉黑重试，但重试也换不来种子。

**16. 下载完成、arr 也显示已入库，但 Jellyfin 里就是没有**
先分清是在哪一层断的：

```bash
# arr 认为入库了？
curl -s -H "X-Api-Key: <RADARR_KEY>" http://<SERVER_IP>:7878/api/v3/movie | jq '.[] | {title, hasFile, path}'
# 文件真的在媒体目录里？
ls -la /app/jellyfin/media/media/movies/
# Jellyfin 扫到了吗？
curl -s -H "X-Emby-Token: <JELLYFIN_TOKEN>" \
  "http://<SERVER_IP>:8096/Items?IncludeItemTypes=Movie&Recursive=true" | jq .TotalRecordCount
```

三层都正常却还是 0 条，八成是**媒体库建好了但从来没扫描过**。手动触发一次：

```bash
curl -X POST -H "X-Emby-Token: <JELLYFIN_TOKEN>" http://<SERVER_IP>:8096/Library/Refresh
```

长期解法见 5.4 节：开实时监控 + arr 的 MediaBrowser 通知。

注意 `/Library/MediaFolders` 这个接口**不返回** `Locations` 字段（显示 `None`），别被它误导以为路径没配上；要看路径用 `/Library/VirtualFolders`。

**17. arr 里找不到 "Jellyfin" 这个通知类型**
Radarr/Sonarr 把 Emby/Jellyfin 统一叫 `MediaBrowser`。API 里按 `implementation == "MediaBrowser"` 找，字段是 `host` / `port` / `apiKey` / `useSsl` / `updateLibrary`。

**18. 下载的片子播放时没有字幕，字幕菜单也是空的**
先分清"没有字幕轨"和"字幕没下载"：

```bash
# 文件里到底有没有字幕流
docker exec jellyfin /usr/lib/jellyfin-ffmpeg/ffprobe -v error \
  -show_entries stream=index,codec_type,codec_name -of compact "/media/movies/xxx/xxx.mp4"
# 只有 video + audio 两行 = 本来就没有字幕，需要外挂
```

外挂字幕三条路，按省事程度排序：

1. **Bazarr 自动下载**（配好账号后一劳永逸，见 5.5 节）
2. **手动放文件**：把 `xxx.zh.srt` 放到视频同目录，Jellyfin 扫描即识别（这个最可靠，几十秒见效）
3. **换带中字的片源**：优先挑国内组的中字发行

顺带一个常见误判：**播放质量/转码选项里没有可选项，不代表出问题了**。H.264 + AAC 这类组合会走 Direct Play，本来就没有转码分支可选。

**19. 语言配置界面改了、重启后又变回去**
Bazarr 的语言配置编辑是**两段式保存**：弹窗里的 `Confirm` 只更新页面状态，必须再点页面顶部的 `Save`（通常显示未保存条数，如 `Save 1`）才落库。校验方法：直接读数据库看 `items` 是否变了。

```bash
python3 -c "
import sqlite3, json
c = sqlite3.connect('/app/jellyfin/bazarr/config/db/bazarr.db')
for (it,) in c.execute('select items from table_languages_profiles'):
    print(json.dumps(json.loads(it), ensure_ascii=False))"
```

语言是否"启用"也存在数据库里（`table_settings_languages` 的 `enabled`），改动后要重启容器才会被进程重新加载。

## 10. 以后拿到 PT 邀请，怎么升级

这套结构最大的好处是升级路径干净：

1. 在 Prowlarr 里加 PT indexer（多数站用 Passkey/Cookie 方式），Sonarr/Radarr 会自动收到，**不用改任何 arr 配置**。
2. 在 qB 里给 PT 站单独建分类和保存路径，配合站点规则做限速/做种时长。
3. 想搞跨站辅种再加 cross-seed；想抢首发再加 autobrr。这两个都是可选件，不加也能正常用。
4. 想做库治理（自动清理没人看的内容）再加 Maintainerr。

也就是说：**现在这套不是过渡方案，而是同一套系统的低配版**。

## 11. 小结

- 没有 PT 时，Prowlarr + Sonarr/Radarr 依然成立，只是索引质量下降，要接受"国产内容手动、冷门资源靠运气"。
- 一体化方案（MoviePilot 等）在公开站覆盖和用户认证上有门槛，不适合零 PT 起步。
- 真正决定体验的不是容器数量，而是**两件事**：`/data` 单一根目录下的一致路径（硬链接），和 `NO_PROXY` 写全的代理配置。
- 代理只给索引器和刮削，下载器一定直连。

相关单组件部署细节，见文档区：

- [Jellyfin 部署](/docs/tutorials/docker/deployments/Jellyfin部署)
- [Jellyseerr / Seerr 部署](/docs/tutorials/docker/deployments/Jellyseerr部署)
