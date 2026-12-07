---
title: Redis
date: 2026-06-17 11:29
tags: [redis, docker, deployment]
---

# Redis

本文提供 Redis 的配置示例与配置原因说明。

## 1. 目录与挂载约定

```text
/app/redis/
├─ docker-compose.yml
├─ .env
├─ users.acl
├─ data/
└─ logs/
```

说明：

- `data`：Redis 持久化数据目录（RDB/AOF）
- `logs`：Redis 日志目录，便于问题定位
- `users.acl`：Redis ACL 用户配置文件
- `.env`：存放密码，compose 里用 `${REDIS_PASSWORD}` 注入，避免密码进版本库或文档

## 2. ACL 配置文件

`/app/redis/users.acl`：

```text
user default on >change_me ~* &* +@all
```

说明：

- `default`：Redis 默认用户名
- `on`：启用该用户
- `>change_me`：设置密码。**`>` 是 ACL 语法前缀，不可省略**，Redis 靠它区分密码与其他指令；省略会报 `Syntax error`
- `~*`：允许访问所有 key。`~` 是 key pattern 前缀
- `&*`：允许访问所有 Pub/Sub 频道。`&` 是 channel pattern 前缀
- `+@all`：允许执行所有命令。`+` 是权限授予前缀，`@all` 表示所有命令类别

> **注意**：ACL 文件必须使用 LF 换行（Unix 风格），不能是 CRLF（Windows 风格），否则 Redis 会报 `Syntax error`。创建文件时可使用 `printf 'user default on >change_me ~* &* +@all\n' > /app/redis/users.acl`，或在已有文件上执行 `sed -i 's/\r$//' /app/redis/users.acl` 转换行尾。

## 3. 运行用户与目录权限

这一节是 Redis 容器化最容易踩坑的地方：容器能起来但反复重启，`docker logs redis` 还是**空的**——因为日志写在文件里，文件没写成之前进程就退出了。

### 3.1 默认行为

镜像的 entrypoint 以 root 启动后会把自己的**工作目录 `/data`** chown 给 `redis` 用户，再降权执行 `redis-server`。但它**不会**处理日志目录，也不会处理挂进来的 ACL 文件。于是出现两类故障：

| 故障 | 现象 | 原因 |
| --- | --- | --- |
| ACL 文件读不到 | 容器 `Restarting (1)`，`docker logs` 为空 | 宿主上 `users.acl` 是 `600` 且属主不是容器内 `redis` 用户，降权后打不开文件 |
| 日志目录写不进 | 日志里出现 `Can't open the log file: Permission denied` | `logs/` 属主是宿主用户，容器内 `redis` 用户没有写权限 |

### 3.2 推荐做法：固定运行用户

把容器运行用户固定成**宿主目录的属主**（下面示例与宿主 UID 1000 对齐），AOF、日志、ACL 就都在同一个 UID 下，宿主机可以直接 `cat` 日志、直接备份数据：

```yaml
    user: "1000:1000"
```

对应地在宿主上把目录交给同一个用户，ACL 文件可以安全地留在 `600`：

```bash
mkdir -p /app/redis/{data,logs}
chown -R 1000:1000 /app/redis/data /app/redis/logs
chmod 600 /app/redis/users.acl
```

用户 ID 不一致时（`id` 查宿主 UID）按实际情况调整：要么把 `user` 改成宿主 UID，要么把目录 chown 成容器内 `redis` 用户的 UID（`docker exec redis id` 可查）。

> **切换运行用户后数据归属也会变**：以 root 跑过一次的实例，`data/` 里已经存在 `999:999` 的 `appendonlydir`、`dump.rdb`，改 UID 后 Redis 会报 `Error moving temp append only file on the final destination: Permission denied`。空实例直接删掉重建即可；有数据时先备份，再用容器修属主：
>
> ```bash
> docker run --rm -v /app/redis/data:/data redis:7.2-alpine chown -R 1000:1000 /data
> ```

## 4. Compose 配置示例

`/app/redis/docker-compose.yml`：

```yaml
services:
  redis:
    image: redis:7.2-alpine
    container_name: redis
    restart: unless-stopped
    user: "1000:1000"                # 与宿主数据/日志目录属主一致
    ports:
      - "6379:6379"
    command: ["redis-server", "--appendonly", "yes", "--logfile", "/var/log/redis/redis.log", "--aclfile", "/etc/redis/users.acl"]
    volumes:
      - ./data:/data
      - ./logs:/var/log/redis
      - ./users.acl:/etc/redis/users.acl:ro
      - /usr/share/zoneinfo/Asia/Shanghai:/etc/localtime:ro
    healthcheck:
      test: ["CMD", "redis-cli", "--no-auth-warning", "-a", "${REDIS_PASSWORD}", "ping"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 15s
```

`/app/redis/.env`：

```text
REDIS_PASSWORD=change_me
```

配置原因：

- `user` 固定运行 UID，AOF、日志、ACL 归属统一，宿主可直接读写（详见上一节）
- 密码通过 `.env` 的 `${REDIS_PASSWORD}` 注入，compose 文件和文档里都不出现明文
- `--no-auth-warning` 只是消掉 `-a` 的安全提示，不影响鉴权；不加的话 healthcheck 输出里会夹一行警告，容易让人误判
- `/etc/localtime` 挂载解决时区：`redis:7.2-alpine` 基于 Alpine，**镜像内没有 tzdata**，只设 `TZ` 环境变量不会生效，日志时间会停留在 UTC
- ACL 文件只读挂载，避免运行时意外篡改
- `--appendonly yes` 开启 AOF，提升数据持久化可靠性
- 增加 `healthcheck`，可及时发现 Redis 无响应或启动异常

> Redis 日志文件由 Redis 自己创建，权限受容器内 umask 影响；文件建好后再想改属主需要 root 或容器内操作，所以**先定好运行用户，再首次启动**最省事。

## 5. 验证连接

启动后可通过 `redis-cli` 验证密码认证是否生效：

```bash
# 无密码连接会被拒绝
docker exec -it redis redis-cli ping
# 输出: (error) NOAUTH Authentication required.

# 使用密码连接
docker exec -it redis redis-cli -a change_me ping
# 输出: PONG

# 写入测试
docker exec -it redis redis-cli -a change_me set test_key "hello"
# 输出: OK

# 读取测试
docker exec -it redis redis-cli -a change_me get test_key
# 输出: "hello"

# 查看 ACL 用户列表
docker exec -it redis redis-cli -a change_me acl list
# 输出: user default on #... ~* &* +@all
```

## 6. 常用命令

```bash
# 启动 Redis
cd /app/redis && docker compose up -d

# 关闭 Redis
cd /app/redis && docker compose down

# 查看容器日志（容器自身 stdout，通常为空，因为日志写进了文件）
docker logs -f redis

# 看真正的运行日志
tail -f /app/redis/logs/redis.log

# 确认落盘状态
docker exec redis redis-cli --no-auth-warning -a "$(grep REDIS_PASSWORD /app/redis/.env | cut -d= -f2)" info persistence | grep -E 'aof_enabled|aof_last_write_status'
```
