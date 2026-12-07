---
title: Nexus 私有 Maven 仓库
date: 2026-12-07 16:40
tags: [nexus, docker, maven, deployment]
---

# Nexus 私有 Maven 仓库

Nexus Repository（Sonatype 社区版，`sonatype/nexus3`）是内网自建 Maven 私有仓库的常用方案：既能存放团队自己的 jar（`maven-releases` / `maven-snapshots`），也能代理 Maven Central 缓存第三方依赖，还能用 `maven-public` 把两者合成一个地址给客户端使用。

本文以 Docker Compose 单节点部署为例，说明目录约定、Compose 配置、初始化流程（社区版 EULA、匿名只读、账号权限）、客户端 `settings.xml`/`pom.xml` 配置以及常见报错。

## 1. 目录与挂载约定

```text
/app/nexus/
├─ docker-compose.yml
├─ credentials.txt        # 本地保存的 admin / deployer 密码（600）
└─ data/                  # 容器内 /nexus-data，全部数据在这里
   ├─ admin.password      # 首次启动生成的初始密码，改密后自动删除
   ├─ blobs/              # Blob Store：jar/pom 实际内容
   ├─ db/                 # H2 元数据库
   ├─ etc/                # nexus.properties 等
   ├─ keystores/          # 证书与密钥
   └─ log/                # 运行日志（含任务的独立日志）
```

说明：

- 只有 `data/` 需要持久化，升级镜像、重建容器都不影响数据；备份就是停服务后打包 `data/`
- `data/` 属主必须与容器内运行用户一致，否则启动时报权限错误

### 目录权限

官方镜像默认以容器内 `nexus`（**UID 200**）运行。如果用宿主普通用户（常见是 UID 1000）直接 `mkdir` 出来的目录，两种对齐方式：

| 做法 | 说明 |
| --- | --- |
| Compose 里写 `user: "1000:1000"`（本文采用） | 宿主目录属主天然对齐，不需要 sudo/chown，代价是不能再用镜像自带的 UID 200 |
| 保持镜像默认 UID 200 | 需要 `sudo chown -R 200:200 /app/nexus/data`；没有 sudo 时可用 `docker run --rm -v /app/nexus/data:/d alpine chown -R 200:200 /d` 借容器改属主 |

不要中途在两个 UID 之间来回切：已经写入的 blob 属于旧 UID，新 UID 读不了，表现为仓库里能看到组件、下载却 404/500。

## 2. Compose 配置示例

`/app/nexus/docker-compose.yml`：

```yaml
name: nexus

services:
  nexus:
    image: sonatype/nexus3:3.99.0
    container_name: nexus
    restart: unless-stopped
    user: "1000:1000"            # 与宿主 /app/nexus/data 属主一致
    ports:
      - "8081:8081"
    environment:
      TZ: Asia/Shanghai
      INSTALL4J_ADD_VM_PARAMS: >-
        -Xms1g -Xmx2g -XX:MaxDirectMemorySize=2g
        -Djava.util.prefs.userRoot=/nexus-data/javaprefs
    ulimits:
      nofile:
        soft: 65536
        hard: 65536
    volumes:
      - ./data:/nexus-data
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:8081/service/rest/v1/status"]
      interval: 30s
      timeout: 10s
      retries: 5
      start_period: 180s
```

配置原因：

- **镜像打具体版本号**。`latest` 每次重建都可能换大版本，而 Nexus 升级会原地迁移 H2 元数据库，降级不回去；固定 `3.99.0` 后由人决定何时升级
- **`8081` 是 Nexus 唯一入口**，UI、REST API、Maven 上传下载都走它；宿主 `8080` 常被其他服务占用，部署前先 `ss -tlnp | grep -E '8080|8081'` 确认
- **`INSTALL4J_ADD_VM_PARAMS`** 是官方镜像暴露的 JVM 参数入口。不写时脚本默认 `-Xmx2703m`；小内存机器上要往下压，多人共用要往上调（Nexus 吃内存主要在处理大仓库索引重建时）
- **`-Djava.util.prefs.userRoot=/nexus-data/javaprefs`** 保留镜像默认值：容器内 `$HOME` 不可写时，Java 会尝试在用户目录建 `prefs`，指到数据卷里才不报 `Could not create... prefs` 警告
- **`nofile: 65536`** Nexus 打开文件数远高于 Docker 默认，批量下载时 `Too many open files` 就是这个没设
- **healthcheck 用 `/service/rest/v1/status`**：这个接口返回 200 才代表 REST 与服务端都起来了（`/` 页面在初始化时也能返回内容，容易误判）

## 3. 首次启动与初始化

```bash
mkdir -p /app/nexus/data
cd /app/nexus && docker compose up -d
docker logs -f nexus        # 首次启动要建库，约 30 秒到 1 分钟
```

### 3.1 等待就绪

```bash
until [ "$(curl -s -o /dev/null -w '%{http_code}' http://localhost:8081/service/rest/v1/status)" = "200" ]; do
  echo waiting...; sleep 5
done
echo ready
```

启动过程中日志在刷 `Creating schema for xxxDAO`，属于正常的建库过程，不是异常。

### 3.2 获取初始 admin 密码

`/app/nexus/data/admin.password`：

```bash
cat /app/nexus/data/admin.password
```

用户名固定 `admin`。这个文件在**改密成功后会被自动删除**，所以务必先记下来，不要在改密前把目录重置掉。

### 3.3 必须接受社区版 EULA（3.99 起）

新版社区版要求先接受 Sonatype CE 最终用户许可协议，否则**任何写操作都会返回 403**：

```
You must accept the End User License Agreement (EULA) through the onboarding wizard
or REST API before proceeding.
```

REST 接口是 `POST /service/rest/v1/system/eula`，参数里必须**原样回传** `GET` 拿到的 `disclaimer` 字符串，只传 `{"accepted": true}` 会报 `500 Invalid EULA disclaimer`：

```bash
INIT=$(cat /app/nexus/data/admin.password)

curl -s -u "admin:$INIT" http://localhost:8081/service/rest/v1/system/eula > /tmp/eula.json
python3 - <<'PY'
import json
d = json.load(open('/tmp/eula.json'))
d['accepted'] = True
json.dump(d, open('/tmp/eula-post.json', 'w'))
PY
curl -s -o /dev/null -w '%{http_code}\n' -u "admin:$INIT" \
  -X POST -H 'Content-Type: application/json' \
  --data @/tmp/eula-post.json http://localhost:8081/service/rest/v1/system/eula
```

返回 `204` 即接受完成，`GET` 该接口应看到 `"accepted": true`。也可以在 Web UI 初始化向导里勾选。

### 3.4 开启匿名只读

新版默认**关闭**匿名访问，未开启时仓库内容对匿名用户一律 `401`：浏览器打开 UI 需要登录，`mvn` 不带账号拉依赖直接失败：

```bash
curl -s -u "admin:$INIT" -X PUT -H 'Content-Type: application/json' \
  -d '{"enabled": true, "userId": "anonymous", "realmName": "NexusAuthorizingRealm"}' \
  http://localhost:8081/service/rest/v1/security/anonymous
```

开启后匿名可读所有仓库内容，但**不能写**（匿名 `PUT` 仍返回 `401`），写操作必须用带权限的账号，这是内网自用的合理默认。

### 3.5 修改 admin 密码

```bash
NEWPW="Nexus-$(openssl rand -hex 6)"
curl -s -o /dev/null -w '%{http_code}\n' -u "admin:$INIT" \
  -X PUT -H 'Content-Type: text/plain' --data "$NEWPW" \
  http://localhost:8081/service/rest/v1/security/users/admin/change-password
```

返回 `204` 后 `admin.password` 文件会被清理，新密码写到本地 `credentials.txt`（`chmod 600`）保存，不要提交到仓库。

## 4. 仓库规划

社区版自带四个 Maven 仓库，够单团队使用：

| 仓库 | 类型 | 用途 |
| --- | --- | --- |
| `maven-releases` | hosted | 存放正式版本 jar，客户端 `deploy` 的目标 |
| `maven-snapshots` | hosted | 存放 `-SNAPSHOT` 版本，可被反复覆盖 |
| `maven-central` | proxy | 代理远端中央仓库，缓存第三方依赖 |
| `maven-public` | group | 上面三个的聚合地址，**客户端只需要这一个 URL** |

`maven-public` 的成员顺序决定查找优先级：先 `maven-releases` → `maven-snapshots` → `maven-central`，所以同名组件永远拿自己仓库的版本，不会被远端覆盖。

### 4.1 把 maven-central 指向国内镜像

Nexus 在容器里直连 `repo1.maven.org` 往往只有几百 KB/s，换成阿里云镜像后实测能到 1.7 MB/s：

```bash
curl -s -u "admin:$NEWPW" -X PUT -H 'Content-Type: application/json' \
  http://localhost:8081/service/rest/v1/repositories/maven/proxy/maven-central -d '{
  "name": "maven-central",
  "online": true,
  "storage": {"blobStoreName": "default", "strictContentTypeValidation": true, "writePolicy": "ALLOW"},
  "proxy": {"remoteUrl": "https://maven.aliyun.com/repository/public",
            "contentMaxAge": 1440, "metadataMaxAge": 1440},
  "negativeCache": {"enabled": true, "timeToLive": 1440},
  "httpClient": {"blocked": false, "autoBlock": true,
                 "connection": {"retries": 2, "userAgent": "Nexus/3.99.0", "timeout": 60,
                                "enableCircularRedirects": false, "enableCookies": false}},
  "maven": {"versionPolicy": "MIXED", "layoutPolicy": "PERMISSIVE", "contentDisposition": "ATTACHMENT"}
}'
```

要点：

- `contentMaxAge` / `metadataMaxAge` 单位是分钟，`1440` 即一天；缓存到期前重复请求不会回源
- `versionPolicy` 必须是 `MIXED`，写成 `RELEASE` 会导致 `-SNAPSHOT` 依赖拉不到
- 走国内镜像就不必再给容器配 `HTTP_PROXY`；如果所在网络只能经代理出网，再按 [Jenkins 部署](./Jenkins部署) 里的代理写法加 `HTTP_PROXY`/`NO_PROXY`，内网段必须写进 `NO_PROXY`

### 4.2 允许同一版本重复发布

`maven-releases` 默认 `writePolicy=ALLOW_ONCE`，同名版本第二次上传直接报错：

```
Repository does not allow updating assets: maven-releases
```

自用场景（改个 bug 版本号懒得升）建议放开为 `ALLOW`：

```bash
for r in maven-releases maven-snapshots; do
  ver=$([ "$r" = maven-releases ] && echo RELEASE || echo SNAPSHOT)
  curl -s -o /dev/null -w "$r: %{http_code}\n" -u "admin:$NEWPW" \
    -X PUT -H 'Content-Type: application/json' \
    http://localhost:8081/service/rest/v1/repositories/maven/hosted/$r -d "{
    \"name\": \"$r\",
    \"online\": true,
    \"storage\": {\"blobStoreName\": \"default\", \"strictContentTypeValidation\": true, \"writePolicy\": \"ALLOW\"},
    \"maven\": {\"versionPolicy\": \"$ver\", \"layoutPolicy\": \"PERMISSIVE\", \"contentDisposition\": \"ATTACHMENT\"}
  }"
done
```

多人协作、需要「同名版本内容不可变」作为发布纪律时，保持 `ALLOW_ONCE`，用版本号+1 的方式发布。

## 5. 部署账号与权限

CI 或本机发布不应该用 `admin`。给发布单独建角色 + 账号：

```bash
# 1) 角色：可写两个 hosted 仓库，可读 group
curl -s -u "admin:$NEWPW" -X POST -H 'Content-Type: application/json' \
  http://localhost:8081/service/rest/v1/security/roles -d '{
  "id": "nx-maven-deploy",
  "name": "nx-maven-deploy",
  "description": "Maven 部署：可写 maven-releases/maven-snapshots，可读 maven-public",
  "privileges": [
    "nx-repository-view-maven2-maven-releases-browse",
    "nx-repository-view-maven2-maven-releases-read",
    "nx-repository-view-maven2-maven-releases-add",
    "nx-repository-view-maven2-maven-releases-edit",
    "nx-repository-view-maven2-maven-snapshots-browse",
    "nx-repository-view-maven2-maven-snapshots-read",
    "nx-repository-view-maven2-maven-snapshots-add",
    "nx-repository-view-maven2-maven-snapshots-edit",
    "nx-repository-view-maven2-maven-public-browse",
    "nx-repository-view-maven2-maven-public-read",
    "nx-repository-view-maven2-maven-central-browse",
    "nx-repository-view-maven2-maven-central-read"
  ],
  "roles": []
}'

# 2) 账号
DPW="Deploy-$(openssl rand -hex 6)"
curl -s -u "admin:$NEWPW" -X POST -H 'Content-Type: application/json' \
  http://localhost:8081/service/rest/v1/security/users -d "{
  \"userId\": \"deployer\",
  \"firstName\": \"Maven\",
  \"lastName\": \"Deployer\",
  \"emailAddress\": \"deployer@example.local\",
  \"source\": \"default\",
  \"status\": \"active\",
  \"roles\": [\"nx-maven-deploy\"],
  \"password\": \"$DPW\"
}"
```

权限点命名规律是 `nx-repository-view-<format>-<仓库名>-<动作>`，动作只有 `browse`/`read`/`add`/`edit`/`delete` 五种，其中**发布只需要 `add`+`edit`**：`add` 是上传资产，`edit` 是更新 `maven-metadata.xml`，只给 `add` 会出现 jar 传上去了但 `mvn deploy` 在更新元数据时 403。

只想让新账号能读、不给写，就把 `add`/`edit` 去掉。

## 6. 客户端配置

### 6.1 settings.xml

```xml
<settings xmlns="http://maven.apache.org/SETTINGS/1.0.0">
  <mirrors>
    <!-- 第三方依赖走阿里云，避免直连中央仓库过慢 -->
    <mirror>
      <id>aliyun-public</id>
      <mirrorOf>central</mirrorOf>
      <url>https://maven.aliyun.com/repository/public</url>
    </mirror>
    <!-- 关键：Maven 3.9+ 默认封禁 http 仓库，内网 Nexus 是 http 必须放行 -->
    <mirror>
      <id>maven-default-http-blocker</id>
      <mirrorOf>dummy</mirrorOf>
      <name>Disabled Maven default HTTP blocker for intranet Nexus</name>
      <url>http://0.0.0.0/</url>
      <blocked>false</blocked>
    </mirror>
  </mirrors>

  <servers>
    <server>
      <id>nexus-releases</id>
      <username>deployer</username>
      <password>改成 deployer 的密码</password>
    </server>
    <server>
      <id>nexus-snapshots</id>
      <username>deployer</username>
      <password>改成 deployer 的密码</password>
    </server>
  </servers>
</settings>
```

两个必须知道的点：

- **Maven 3.9+ 会拦截所有 http 仓库**，报错形如
  ```
  Could not transfer artifact ... from/to maven-default-http-blocker (http://0.0.0.0/):
  Blocked mirror for repositories: [nexus-public (http://192.168.88.17:8081/repository/maven-public/, default, releases+snapshots)]
  ```
  上面的 `maven-default-http-blocker` 覆盖项是标准解法（把内置拦截器的 `mirrorOf` 改成不匹配任何仓库）；另一条路是给 Nexus 前端挂 Nginx 上 HTTPS
- **`server` 的 `id` 必须与 `pom.xml` 里 `distributionManagement` 的 `repository`/`snapshotRepository` 的 `id` 完全一致**，Maven 靠这个 id 找凭据，不一致时报 `401 Unauthorized`，与密码对错无关

### 6.2 pom.xml（发布侧）

```xml
<distributionManagement>
  <repository>
    <id>nexus-releases</id>
    <url>http://192.168.88.17:8081/repository/maven-releases/</url>
  </repository>
  <snapshotRepository>
    <id>nexus-snapshots</id>
    <url>http://192.168.88.17:8081/repository/maven-snapshots/</url>
  </snapshotRepository>
</distributionManagement>
```

版本号带 `-SNAPSHOT` 时 Maven 自动发到 `snapshotRepository`，不带则发到 `repository`，不需要手动改地址。

### 6.3 pom.xml（消费侧）

```xml
<repositories>
  <repository>
    <id>nexus-public</id>
    <url>http://192.168.88.17:8081/repository/maven-public/</url>
    <releases><enabled>true</enabled></releases>
    <snapshots><enabled>true</enabled></snapshots>
  </repository>
</repositories>
```

只想让所有构建统一走内网仓库时，也可以把 `maven-public` 写成 `<mirrorOf>*</mirrorOf>` 的 mirror，用 Nexus 代理全部远端，代价是 Nexus 不可用时所有构建都会失败。

## 7. 验证

### 7.1 服务端

```bash
# 就绪
curl -s http://192.168.88.17:8081/service/rest/v1/status -o /dev/null -w '%{http_code}\n'   # 200

# 代理仓库是否生效（走 group 拉一个中央仓库的 pom）
curl -s -o /dev/null -w '%{http_code}\n' \
  http://192.168.88.17:8081/repository/maven-public/org/springframework/spring-core/6.2.0/spring-core-6.2.0.pom  # 200

# 仓库列表
curl -s -u admin:密码 http://192.168.88.17:8081/service/rest/v1/repositories | python3 -m json.tool | head -20
```

### 7.2 发布

```bash
cd /path/to/your-project
mvn -B -s ~/.m2/settings.xml deploy
```

成功日志：

```
[INFO] Uploading to nexus-releases: http://192.168.88.17:8081/repository/maven-releases/com/example/nexus/demo-lib/1.0.0/demo-lib-1.0.0.jar
[INFO] Uploaded to nexus-releases: ... (2.2 kB at 44 kB/s)
[INFO] BUILD SUCCESS
```

不用 Maven 也能验证上传通道，直接 PUT 单个文件：

```bash
curl -u deployer:密码 -X PUT -H 'Content-Type: application/java-archive' \
  --upload-file demo-1.0.0.jar \
  http://192.168.88.17:8081/repository/maven-releases/com/example/demo/1.0.0/demo-1.0.0.jar   # 201
```

`-X PUT` 不能省：`--data-binary` / `-d` 默认是 POST，打过去会得到 `405 Method Not Allowed`。

### 7.3 拉取

新建一个工程，依赖刚发布的包，只配 6.3 的 `repositories`：

```bash
mvn -B -s ~/.m2/settings.xml compile
```

能编译通过、`~/.m2/repository/<groupId>/<artifactId>/` 下出现该版本，说明「发布 → 聚合仓库 → 解析」整条链路通了。

### 7.4 持久化

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://192.168.88.17:8081/repository/maven-public/com/example/nexus/demo-lib/1.0.0/demo-lib-1.0.0.jar  # 200
cd /app/nexus && docker compose restart
# 等 status 恢复 200 后再拉一次，仍是 200 即数据在 data/ 里
```

## 8. 备份与升级

- **备份**：`docker compose stop` 后打包 `/app/nexus/data`（H2 库在运行中直接复制可能拿到不一致快照）。数据量大的仓库用 Nexus 自带的任务 `Admin → System → Tasks → Create backup` 更稳
- **升级**：改 `docker-compose.yml` 里的镜像版本 → `docker compose up -d`。Nexus 启动时自动迁移数据库，**迁移后不能回退到旧镜像**，升级前先备份
- **不要做的事**：删 `data/blobs` 下文件、多实例共用同一个 `data` 目录（H2 不支持并发、会锁库）

## 9. 常用命令

```bash
cd /app/nexus && docker compose up -d          # 启动 / 应用配置变更
cd /app/nexus && docker compose logs -f nexus  # 跟踪日志
cd /app/nexus && docker compose restart        # 重启
cd /app/nexus && docker compose down           # 停止并删除容器（data/ 保留）
docker exec nexus df -h /nexus-data           # 数据卷用量
du -sh /app/nexus/data                        # 宿主侧用量
```

## 10. 常见报错

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 启动报 `mkdir: cannot create directory '/nexus-data/...': Permission denied` | `data/` 属主与容器运行 UID 不一致 | 统一 `user:` 与目录属主，或 `chown 200:200` |
| UI 能打开，`mvn deploy` 返回 `401 Unauthorized` | `server.id` 与 `distributionManagement` 的 `id` 不一致，或密码错 | 对齐 id，核对 `credentials.txt` |
| 写操作返回 `403` 并提示 `must accept the End User License Agreement` | 社区版 EULA 未接受 | 见 3.3 |
| 匿名 `GET` 返回 `401` | 匿名访问被关闭 | 见 3.4 |
| 下载返回 404，但 UI 里能看到组件 | 匿名只读未开通，或组件在别的仓库 | 先带账号 `curl -u` 验证，再查仓库归属 |
| `Repository does not allow updating assets: maven-releases` | `writePolicy=ALLOW_ONCE` 且版本已存在 | 见 4.2，或提升版本号 |
| `Blocked mirror for repositories: [nexus-public (http://...)]` | Maven 3.9+ 默认封禁 http 仓库 | 见 6.1 的 blocker 覆盖 |
| `Could not transfer ... maven-metadata.xml ... 403` | 部署账号缺 `edit` 权限 | 给角色补 `...-edit` |
| curl 上传返回 `400` | `strictContentTypeValidation` 打开时内容与扩展名不符（文本冒充 `.jar`） | 传真实 jar，或把 `Content-Type` 写对 |
| curl 上传返回 `405` | 少了 `-X PUT`，被当成 POST | 显式 `-X PUT` |
| 拉依赖特别慢 / 卡在下载中央仓库 | `maven-central` 仍指向 `repo1.maven.org` | 见 4.1 换国内镜像 |
| 容器 `healthy` 但页面长时间转圈 | 首次启动在建库、或 JVM 堆太小频繁 GC | 看 `docker logs`，必要时上调 `-Xmx` |
