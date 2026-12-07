---
title: Jenkins
date: 2026-06-17 11:29
tags: [jenkins, docker, deployment, ci-cd]
---

# Jenkins

本文提供 Jenkins CI/CD 服务器的配置示例与配置原因说明。

## 1. 目录与挂载约定

```text
/app/jenkins/
├─ docker-compose.yml
└─ data/
```

说明：

- `data`：Jenkins 主目录，包含配置、任务、插件等所有数据

### 目录权限

`jenkins/jenkins:lts-jdk21` 镜像在容器内以 **UID 1000** 的 `jenkins` 用户运行（非 root）。挂载 `./data:/var/jenkins_home` 后，宿主机 `data/` 目录必须归属 UID 1000，否则容器内 jenkins 用户无写权限，启动时会报：

```
INSTALL WARNING: User: missing rw permissions on JENKINS_HOME: /var/jenkins_home
Can not write to /var/jenkins_home/copy_reference_file.log. Wrong volume permissions?
```

三种处理方式，按优先级选择：

| 情况 | 做法 |
| --- | --- |
| 宿主机操作用户本身就是 UID 1000 | 直接 `mkdir -p /app/jenkins/data` 即可，属主天然对齐，不需要 `chown`、也不需要 sudo |
| 操作用户不是 UID 1000 | `sudo chown -R 1000:1000 /app/jenkins/data` |
| 不想动宿主权限 | 在 compose 里固定 `user: "1000:1000"`，但宿主目录属主仍需与之匹配 |

排查时可用 `id` 确认宿主 UID，用 `docker exec jenkins id` 确认容器内 UID。

## 2. Compose 配置示例

`/app/jenkins/docker-compose.yml`：

```yaml
services:
  jenkins:
    image: jenkins/jenkins:lts-jdk21
    container_name: jenkins
    restart: unless-stopped
    ports:
      - "31000:8080"
      - "50000:50000"
    environment:
      TZ: Asia/Shanghai
      JAVA_OPTS: "-Xmx2g -Duser.timezone=Asia/Shanghai"
    volumes:
      - ./data:/var/jenkins_home
```

配置原因：

- 使用 `lts-jdk21` 镜像，容器内已预装 JDK 21，无需额外安装
- 端口 `31000:8080` 避免与宿主机其他服务冲突（很多镜像宿主机默认占 `8080`，部署前先用 `ss -tlnp | grep 8080` 确认）
- 端口 `50000:50000` 用于 Jenkins agent 连接
- `TZ` 与 `-Duser.timezone` 一起设，保证构建日志、定时任务、时间戳和宿主一致；宿主机时区不是东八区时这一步不能省
- `-Xmx2g` 限制 JVM 堆，避免 Jenkins 在小内存机器上把内存吃满影响同宿主的其他服务

## 3. 容器内使用宿主 Docker（构建镜像）

默认镜像里没有 docker CLI，流水线无法执行 `docker build` / `docker compose`。把这套能力交给 Jenkins 有两种做法：DinD（起一个独立的 docker daemon）或挂载宿主的 docker socket。单机自用场景直接用宿主 daemon 更简单，也不会出现两层存储、两层网络的问题。

### 3.1 需要补的三样东西

| 依赖 | 挂载/配置 | 作用 |
| --- | --- | --- |
| `/var/run/docker.sock` | `- /var/run/docker.sock:/var/run/docker.sock` | 容器内 CLI 通过 socket 调用宿主 daemon |
| docker CLI 二进制 | `- /usr/bin/docker:/usr/local/bin/docker:ro` | 镜像内没有 CLI，直接从宿主挂进来，版本与 daemon 天然一致 |
| CLI 插件目录 | `- /usr/libexec/docker/cli-plugins:/usr/local/lib/docker/cli-plugins:ro` | 提供 `docker compose`、`docker buildx` 子命令，不挂会报 `unknown command: docker compose` |
| docker 组 GID | `group_add: ["989"]` | socket 权限是 `root:docker 0660`，容器内进程必须属于该 GID 才能打开 |

GID 不能写死，部署前先查：

```bash
getent group docker          # 输出示例：docker:x:989:yunqi
ls -l /var/run/docker.sock   # 输出示例：srw-rw---- 1 root docker
```

`group_add` 填的就是上面查到的数字 GID。

### 3.2 完整 compose

```yaml
services:
  jenkins:
    image: jenkins/jenkins:lts-jdk21
    container_name: jenkins
    restart: unless-stopped
    ports:
      - "31000:8080"
      - "50000:50000"
    environment:
      TZ: Asia/Shanghai
      JAVA_OPTS: "-Xmx2g -Duser.timezone=Asia/Shanghai"
    group_add:
      - "989"                                  # 宿主 docker 组 GID
    volumes:
      - ./data:/var/jenkins_home
      - /app/jenkins/data:/app/jenkins/data    # 同一目录的第二挂载点，宿主可见路径
      - /var/run/docker.sock:/var/run/docker.sock
      - /usr/bin/docker:/usr/local/bin/docker:ro
      - /usr/libexec/docker/cli-plugins:/usr/local/lib/docker/cli-plugins:ro
```

### 3.3 为什么要把 `data` 挂两遍

Jenkins 把 workspace 的路径按容器内视角传给宿主 daemon。容器内 `/var/jenkins_home/workspace/job` 在宿主上并不存在，流水线里一旦出现 `docker run -v $WORKSPACE:/src`，daemon 拿到的是容器内路径，会挂出一个空目录。

把 `/app/jenkins/data` 以**相同路径**再挂一次后，宿主路径和容器路径一致，脚本里可以显式使用宿主路径：

```groovy
sh "docker run --rm -v /app/jenkins/data/workspace/${env.JOB_NAME}:/src -w /src maven:3.9-eclipse-temurin-21 mvn -B test"
```

`docker build` 不受影响——构建上下文由 CLI 打包后通过 socket 传给 daemon，不经过宿主路径。

### 3.4 验证与风险

验证（容器内能看到宿主 daemon 即为成功）：

```bash
docker exec -u jenkins jenkins docker version
docker exec -u jenkins jenkins docker compose version
```

风险：拿到 docker socket 等价于拿到宿主 root（可以起 `--privileged` 容器、挂载宿主根目录）。仅限内网自用或可信网络，不要把这种 Jenkins 直接暴露公网；对外暴露时应换成受限的 agent 或 DinD 方案。

## 4. 代理配置

Jenkins 在国内环境基本必须配代理，理由有两个：插件从 `updates.jenkins.io` 及其境外 CDN 镜像下载；流水线要拉 GitHub、Maven Central 等境外仓库。不配代理的典型现象是「插件装到一半，一批插件报 `Failed to load: <依赖>`」，以及「构建卡在 git clone 不动」。

代理要配三层，少一层就有某个环节仍然连不上：

| 层面 | 谁在用 | 配在哪 |
| --- | --- | --- |
| Jenkins 自身 | Update Center、插件下载（Jenkins JVM 内的 HTTP 客户端） | `$JENKINS_HOME/proxy.xml`，等价于 UI 的 `Manage Jenkins → Plugins → Advanced settings → HTTP Proxy Configuration` |
| Java 内部下载 | 各插件自带的下载器（如 NodeJS 工具安装） | `JAVA_OPTS` 里的 `-Dhttp.proxyHost` 等 JVM 系统属性 |
| 构建子进程 | `git`、`curl`、`mvn`、`npm`、`docker pull` | compose `environment` 的 `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`（大小写两份都写） |

### 4.1 proxy.xml

`/app/jenkins/data/proxy.xml`：

```xml
<?xml version='1.1' encoding='UTF-8'?>
<hudson.ProxyConfiguration>
  <name>192.168.88.7</name>
  <port>7890</port>
  <noProxyHost>localhost
127.0.0.1
::1
192.168.88.0/24
192.168.1.0/24
10.0.0.0/8
172.16.0.0/12</noProxyHost>
  <testUrl>https://github.com</testUrl>
</hudson.ProxyConfiguration>
```

要点：

- `noProxyHost` 用**换行分隔**，支持 CIDR 和 `*` 通配；内网段必须写进去，否则 Jenkins 访问内网 Git、私有镜像仓库、数据库都会被转发到代理，直接连不上
- 文件属主与容器运行用户一致：`chown 1000:1000 /app/jenkins/data/proxy.xml`
- 改完需要重启容器才生效（`docker compose up -d --force-recreate`）；UI 里改则点保存即生效

### 4.2 JVM 与子进程代理

```yaml
    environment:
      TZ: Asia/Shanghai
      JAVA_OPTS: >-
        -Xmx2g -Duser.timezone=Asia/Shanghai
        -Dhttp.proxyHost=<代理IP> -Dhttp.proxyPort=<端口>
        -Dhttps.proxyHost=<代理IP> -Dhttps.proxyPort=<端口>
        -Dhttp.nonProxyHosts=localhost|127.0.0.1|192.168.88.*|192.168.1.*|10.*|172.16.*|172.17.*|172.18.*|172.19.*|*.local
      HTTP_PROXY: "http://<代理IP>:<端口>"
      HTTPS_PROXY: "http://<代理IP>:<端口>"
      NO_PROXY: "localhost,127.0.0.1,::1,192.168.88.0/24,192.168.1.0/24,10.0.0.0/8,172.16.0.0/12,.local"
      http_proxy: "http://<代理IP>:<端口>"
      https_proxy: "http://<代理IP>:<端口>"
      no_proxy: "localhost,127.0.0.1,::1,192.168.88.0/24,192.168.1.0/24,10.0.0.0/8,172.16.0.0/12,.local"
```

两处写法不一样，别混：

| 位置 | 分隔符 | 支持 CIDR |
| --- | --- | --- |
| `-Dhttp.nonProxyHosts`（Java） | `|` | 不支持，只能用 `*` 通配 |
| `NO_PROXY`（环境变量） | `,` | 支持（curl 7.86+ / 新版 git） |

`172.17.*`、`172.18.*` 这类要列全：Docker 默认 bridge 网段、docker compose 自建网络都在 172.16/12 里，漏了会让容器访问宿主其他服务走代理。

### 4.3 验证

```bash
# JVM 层：启动后元数据文件时间应刷新为刚才
ls -l /app/jenkins/data/updates/default.json

# 子进程层：不加 -x 也应能直连
docker exec -u jenkins jenkins curl -sI https://github.com
docker exec -u jenkins jenkins git ls-remote --heads https://github.com/jenkinsci/jenkins.git | head -1

# 内网应绕过代理
docker exec -u jenkins jenkins curl -sI http://<内网服务IP>:<端口>
```

### 4.4 批量补装插件

镜像自带 `jenkins-plugin-cli`，可以在初始化向导之前把插件装好，比 UI 点选更省事：

```bash
docker exec -u jenkins \
  -e JAVA_TOOL_OPTIONS="-Dhttps.proxyHost=<代理IP> -Dhttps.proxyPort=<端口> -Dhttp.proxyHost=<代理IP> -Dhttp.proxyPort=<端口>" \
  jenkins jenkins-plugin-cli --plugins docker-workflow nodejs \
  --plugin-download-directory /var/jenkins_home/plugins
```

两个坑：

- **必须显式指定 `--plugin-download-directory`**。默认目录是镜像内的 `/usr/share/jenkins/ref/plugins`，普通用户无写权限，工具照样输出 `Done`，但什么都没装
- `jenkins-plugin-cli` 是独立 Java 进程，不读 `proxy.xml`、也不读 `HTTP_PROXY`，代理只能通过 `JAVA_TOOL_OPTIONS` 传进去

装完需要重启容器让插件加载；启动日志里不再出现 `Failed to load` 即为正常。

### 4.5 Git 走 SSH 协议时不走 HTTP 代理

HTTP 代理只接管 HTTP(S) 流量。`git@github.com:xxx/yyy.git` 这类 SSH 地址（22 / 443 端口）不会走代理，表现为无限卡住或 `Connection timed out`。两种处理：

- 流水线里统一用 **HTTPS + Personal Access Token**（推荐，凭据型插件里以 Username/Password 形式存）
- 坚持 SSH：容器里需要有 netcat，`GIT_SSH_COMMAND="ssh -o ProxyCommand='nc -X connect -x <代理IP>:<端口> %h %p'"`；`jenkins/jenkins` 镜像默认**没有** `nc`，得自己做镜像装 `netcat-openbsd`

### 4.6 代理的可用性前提

代理常挂在开发者自己的机器上（Clash 之类，监听 7890）。**那台机器休眠或关机，Jenkins 的全部外网访问立刻失败**，表现出来就是构建「随机」失败、插件装一半报错。长期可用性上有两条路：

- 把代理放在常开的机器上（网关、软路由、或本机常驻一个 client）
- 分层处理：内网与国内依赖走镜像源（Maven 用阿里云、npm 用 npmmirror、Docker 用 registry-mirrors），只有确实境外的依赖才走代理

## 5. 常用命令

```bash
# 启动 Jenkins
cd /app/jenkins && docker compose up -d

# 关闭 Jenkins
cd /app/jenkins && docker compose down

# 查看容器日志
docker logs -f jenkins
```

## 6. 初始化配置

### 获取初始密码

第一次访问时，需要从容器内获取初始化密码。由于已经挂载了目录，可以直接在宿主机上查看：

```bash
cat /app/jenkins/data/secrets/initialAdminPassword
```

### 访问服务

服务启动后，访问 `http://<服务器IP>:31000` 进行初始化配置。

启动过程中 `curl` 返回 `503` 属于正常现象，页面会显示 `Jenkins is getting ready to work`；等到 `/login` 返回 `200` 才算就绪。日志里出现 `Jenkins is fully up and running` 即初始化完成。

### 安装插件

初始化时直接选择社区推荐的插件安装即可，后续可根据需求增减插件。

国内网络下插件下载偏慢，可在 `Manage Jenkins → Plugins → Advanced settings` 把 Update Site 换成国内镜像后重试；镜像不可用时改回默认地址。
