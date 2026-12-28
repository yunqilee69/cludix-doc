---
title: 容器部署
date: 2026-06-17 11:29
---

# 容器部署

本目录收录各类常用服务的 Docker Compose 部署文档，统一遵循 [Docker 规范](../index.md) 中的单应用 compose 模式。

## 中间件

| 服务 | 说明 |
| --- | --- |
| [MySQL](./MySQL部署) | 关系型数据库 |
| [PostgreSQL 18](./PostgreSQL18部署) | 关系型数据库（新部署推荐） |
| [PostgreSQL 主备复制配置说明](./PostgreSQL主备复制配置说明) | 流复制参数与字段说明 |
| [PostgreSQL 17](./PostgreSQL17部署) | 关系型数据库（历史版本） |
| [Redis](./Redis部署) | 缓存与消息队列 |
| [Nacos](./Nacos部署) | 服务注册与配置中心 |
| [RocketMQ](./RocketMQ部署) | 消息队列 |
| [Milvus](./Milvus部署) | 向量数据库 |
| [MinIO](./MinIO部署) | S3 兼容对象存储 |

## 网关与代理

| 服务 | 说明 |
| --- | --- |
| [Nginx](./Nginx部署) | 反向代理与静态资源服务 |
| [NewAPI](./NewAPI部署) | 大模型统一网关 |
| [Bifrost](./Bifrost部署) | AI 网关 |
| [CLIProxyAPI](./CLIProxyAPI部署) | 多提供商兼容 API 代理，包含动态插件启用与验证 |

## 运维工具

| 服务 | 说明 |
| --- | --- |
| [Portainer](./Portainer部署) | Docker 管理面板 |
| [Jenkins](./Jenkins部署) | CI/CD 服务器 |
| [Filebrowser](./Filebrowser部署) | 文件管理器 |
| [OpenList](./OpenList部署) | 多存储文件列表（公开/私有并存） |

## 镜像仓库

| 服务 | 说明 |
| --- | --- |
| [Docker Registry](./DockerRegistry部署) | 轻量级私有镜像仓库 |
| [Harbor](./Harbor部署) | 企业级镜像仓库平台 |

## 制品仓库

| 服务 | 说明 |
| --- | --- |
| [Nexus](./Nexus部署) | Maven 私有仓库（jar 发布 + 中央仓库代理） |

## 媒体服务

| 服务 | 说明 |
| --- | --- |
| [Jellyfin](./Jellyfin部署) | 媒体服务器 |
| [Jellyseerr](./Jellyseerr部署) | 媒体请求管理 |

## AI 应用

| 服务 | 说明 |
| --- | --- |
| [DeerFlow](./DeerFlow部署) | Super Agent Harness（字节跳动开源） |
