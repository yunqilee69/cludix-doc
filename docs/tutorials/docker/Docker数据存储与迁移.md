---
title: Docker 数据存储与迁移
date: 2026-12-22 09:40
tags: [docker, storage, configuration, guide]
---

# Docker 数据存储与迁移

Docker 的镜像、容器、卷、网络元数据和构建缓存通常由 Docker daemon 统一管理。迁移前要先判断数据属于 Docker 数据目录，还是由 bind mount 挂载在宿主机其他位置；两者的备份和迁移方式不同。

## Docker 数据默认存在哪里

### Docker Engine 的数据目录

在常见的 Linux Docker Engine 安装中，默认数据目录是 `/var/lib/docker`。可以用下面的命令查看当前实际目录，不要只根据默认值判断：

```bash
docker info --format '{{.DockerRootDir}}'
```

rootless Docker 通常使用用户目录下的 `~/.local/share/docker`。Docker Desktop 的 Docker Engine 运行在内部虚拟机中，镜像、容器和卷不等同于宿主机上的某个普通 `/var/lib/docker` 目录；Windows 原生和 WSL2 也应按其虚拟磁盘或发行版配置处理，不能直接套用 Linux 宿主机路径。

### 数据目录中的主要内容

| 数据类型 | 典型内容 | 说明 |
| --- | --- | --- |
| 镜像 | 镜像层、manifest、内容寻址存储 | `docker pull`、`docker build` 产生，通常占用最多空间之一 |
| 容器 | 容器元数据、可写层、检查点信息 | 容器删除后，其可写层也会删除；重要业务数据不应只放在可写层 |
| 卷（volume） | `volumes/<卷名>/_data` 下的文件 | 由 Docker 管理，适合保存数据库和应用持久化数据 |
| 容器日志 | 使用 `json-file` 时常见于 `containers/<容器ID>/<容器ID>-json.log` | 实际位置和格式由 `log-driver` 决定，不能假设所有驱动都写这里 |
| 网络 | 网络、端点、沙箱等元数据 | 通常不需要单独复制，Compose 或部署脚本可以重新创建 |
| 构建缓存 | BuildKit/buildx 的缓存和中间层 | 位置依 builder 和 driver 而异，通常不属于业务数据，空间不足时可按需清理 |
| 插件和其他元数据 | Docker 插件、编排或运行时相关数据 | 是否存在取决于启用的功能和 Docker 版本 |

## 不在 Docker 数据目录中的数据

使用 bind mount 时，容器访问的是宿主机指定路径，例如：

```bash
docker run -v /srv/mysql:/var/lib/mysql mysql:8
```

这里的业务数据实际在 `/srv/mysql`，不在 `/var/lib/docker/volumes`。迁移时必须同时复制 `/srv/mysql`，否则只迁移 Docker 数据目录会导致容器配置还在，但业务数据丢失。Compose 文件、环境变量文件、反向代理配置和自定义证书也通常位于项目目录，需要单独备份。

## 迁移整个 Docker 数据目录

适用于把 Docker 数据从系统盘迁移到数据盘，或迁移到另一台同类 Linux 主机。以下示例把数据迁移到 `/data/docker`。

:::warning
`data-root` 只改变 Docker daemon 的数据目录。较新的 Docker Engine 如果启用了 containerd image store，镜像内容和 snapshot 可能位于 `/var/lib/containerd`，不会因为修改 `data-root` 自动迁移；迁移前请先确认 `docker info`、Docker 版本和当前 image store 配置。
:::

### 停止 Docker 并准备目标目录

```bash
sudo systemctl stop docker docker.socket
sudo mkdir -p /data/docker
```

迁移期间不要让 Docker 继续运行，否则可能复制到不一致的数据。

### 复制原数据

```bash
sudo rsync -aHAX --numeric-ids /var/lib/docker/ /data/docker/
```

`-aHAX` 用于尽量保留权限、硬链接、ACL 和扩展属性；目标文件系统需要具备 Docker 存储驱动所需的能力。迁移前建议先做完整备份，并确认目标磁盘空间足够。

### 设置 `data-root`

先备份现有配置，再编辑 `/etc/docker/daemon.json`。保留原有配置，只新增或修改 `data-root`：

```bash
sudo cp /etc/docker/daemon.json /etc/docker/daemon.json.bak
```

编辑 `/etc/docker/daemon.json`，保留原有配置，只新增或修改 `data-root`：

```json
{
  "data-root": "/data/docker"
}
```

如果文件中已经有 `registry-mirrors`、`insecure-registries` 或 `log-driver` 等配置，应合并到同一个合法 JSON 对象中，不能写成两个 JSON 对象。

### 启动并验证

```bash
sudo systemctl daemon-reload
sudo systemctl start docker

docker info --format '{{.DockerRootDir}}'
docker ps -a
docker volume ls
```

如果安装了 `jq`，可以在重启前检查配置文件是否为合法 JSON：

```bash
sudo jq empty /etc/docker/daemon.json
```

确认 `DockerRootDir` 已指向 `/data/docker`，容器、镜像和卷均可见且服务运行正常后，再保留旧目录一段观察期，确认无误后再清理旧数据。

## 迁移到另一台主机

整目录复制适合相同操作系统、相近 Docker 版本和相同存储驱动的环境，但它不是跨版本或跨平台的通用导出格式。更稳妥的做法是按资源导出：

### 镜像

```bash
# 源主机
docker save -o app-images.tar image-a:tag image-b:tag

# 目标主机
docker load -i app-images.tar
```

### 命名卷

先创建目标卷，再通过临时容器打包和恢复卷内容：

```bash
# 源主机
docker run --rm \
  -v app-data:/from \
  -v "$PWD":/backup \
  alpine tar czf /backup/app-data.tar.gz -C /from .

# 目标主机
docker volume create app-data
docker run --rm \
  -v app-data:/to \
  -v "$PWD":/backup \
  alpine sh -c 'tar xzf /backup/app-data.tar.gz -C /to'
```

迁移数据库卷前先停止数据库，避免复制到未完成的事务或不一致的数据文件。恢复后应检查文件属主、权限、SELinux 标签以及数据库版本兼容性。

### 容器和 Compose 配置

容器本身通常不建议通过复制可写层迁移。应保存 Compose 文件、镜像版本、环境变量、卷声明和 bind mount 目录，在目标主机加载镜像、恢复数据后重新执行：

```bash
docker compose up -d
```

### BuildKit 构建缓存

构建缓存不应假设一定位于 Docker 数据根目录。需要迁移缓存时，使用 builder 支持的 cache export/import；不需要迁移时可以清理：

```bash
docker buildx build \
  --cache-from type=local,src=./build-cache \
  --cache-to type=local,dest=./build-cache,mode=max \
  .

docker buildx du
docker buildx prune
```

缓存清理不会删除镜像、容器或卷，但会使后续构建重新执行更多步骤。

## 迁移检查清单

- 记录 `docker info` 中的 `DockerRootDir`、存储驱动和日志驱动。
- 区分 named volume 与 bind mount，并分别备份。
- 停止 Docker 和数据库后再复制数据。
- 保留权限、ACL、扩展属性、符号链接和硬链接。
- 检查目标磁盘空间、文件系统能力、Docker 版本和 CPU 架构。
- 迁移后验证镜像、容器、卷、日志和业务读写，再删除旧数据。
- 不要手工修改 Docker 数据目录内部文件；需要迁移时使用 `data-root`、`docker save/load`、卷备份或 Compose 配置。
