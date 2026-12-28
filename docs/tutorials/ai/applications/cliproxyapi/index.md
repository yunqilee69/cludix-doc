---
title: CLIProxyAPI
date: 2026-12-28 10:45
tags: [ai, llm, proxy, usage]
---

# CLIProxyAPI

CLIProxyAPI 是面向 AI 客户端与 CLI 工具的模型 API 代理，支持将不同提供商的 API Key、OAuth 账户接入兼容接口。客户端连接一个服务地址，即可按配置访问不同渠道的模型。

希望将已有模型账户接入编码工具、统一维护多个渠道，或通过插件扩展代理行为时，可以使用 CLIProxyAPI。安装步骤见 [Docker 部署与插件启用](../../../docker/deployments/CLIProxyAPI部署)。

## 请求如何流转

```text
编码工具 / 聊天客户端 / SDK
           ↓ 客户端 API Key
       CLIProxyAPI
           ↓ 路由、模型映射、协议转换、插件处理
   提供商 API Key / OAuth 账户
           ↓
        上游模型服务
```

客户端提交模型 ID 和对话内容，CLIProxyAPI 根据配置选择上游凭据并转发请求。响应按对应兼容协议返回，客户端可继续使用其支持的 SDK 或 API 调用方式。

## 主要能力

| 能力 | 作用 | 使用时需要确认 |
| --- | --- | --- |
| 多协议兼容 | 提供 OpenAI、Gemini、Claude、Codex 等兼容 API 入口 | 客户端协议与目标渠道支持的能力 |
| 多种凭据接入 | 使用提供商 API Key 或受支持的 OAuth 账户 | 提供商授权方式、账户权限与可用模型 |
| 多账户路由 | 集中配置多个凭据及路由策略 | 凭据状态、配额和所选路由策略 |
| 模型别名 | 为上游模型配置客户端可用的名称 | 客户端模型 ID 与上游模型名的映射 |
| 流式与工具调用 | 为支持这些能力的渠道转发相应请求 | 模型、渠道及客户端共同支持的请求格式 |
| 在线管理面板与 API | 浏览器维护配置、认证与插件，或通过管理 API 自动化操作 | 独立管理密钥、HTTPS 与管理入口访问控制 |
| 动态插件 | 扩展请求处理、路由与管理功能 | 运行包支持、插件兼容性和启用状态 |

具体模型以所接入渠道和 `/v1/models` 返回结果为准。协议转换后的行为受上游能力约束，接入后应验证实际使用的流式响应、工具调用和多模态请求。

## 两类上游接入方式

### API Key 接入

已有提供商 API Key 时，在 `api-keys` 中配置上游地址、密钥和模型映射。OpenAI 兼容渠道可以配置 `openai-compatibility`，通过别名提供统一的模型名称。

这一方式适合先验证代理链路，再逐步增加其他渠道。完整配置示例见 [接入模型上游](../../../docker/deployments/CLIProxyAPI部署#接入模型上游)。

### OAuth 账户接入

受支持的提供商可通过 OAuth 登录接入，认证文件由服务保存并在请求时使用。多账户场景可集中维护认证状态及路由配置。

授权需要按所选提供商的流程操作。服务器部署还需要核对 OAuth 回调地址、端口映射和浏览器访问方式，账户实际可用模型由提供商渠道及账户权限决定。

## 插件能力

CLIProxyAPI 的动态插件用于扩展代理处理链、路由策略或管理功能。官方插件商店提供可发现的插件条目，支持通过管理 API 安装，额外商店源通过配置添加。

插件生效需要逐项满足以下条件。

1. **运行包支持插件加载**。管理响应头 `X-CPA-SUPPORT-PLUGIN: 1` 表示具备编译支持。
2. **开启全局插件能力**。主配置设置 `plugins.enabled: true`。
3. **安装兼容的插件**。插件文件与服务的平台、架构和宿主构建兼容。
4. **启用插件并完成专属配置**。通过 `plugins.configs.<插件ID>` 或管理 API 配置，并检查注册与实际启用状态。

部署教程已开启全局插件能力并持久化插件目录。插件商店安装、单插件开关和状态验证见 [安装并验证插件](../../../docker/deployments/CLIProxyAPI部署#安装并验证插件)。

## 接入 AI 客户端

OpenAI 兼容客户端通常需要以下配置。

| 设置 | 本地部署示例 | 说明 |
| --- | --- | --- |
| Base URL | `http://127.0.0.1:8317/v1` | 按客户端配置规则填写兼容 API 基础地址 |
| API Key | `access.api-keys` 中的一项 | 用于客户端访问代理 |
| Model | `/v1/models` 返回的 ID | 可以是配置的模型别名 |

管理面板从服务的 `/management.html` 入口访问，使用 `management.secret-key` 登录，可在线维护上游、认证状态与插件。模型提供商密钥由代理服务保存，客户端使用代理分配的访问密钥。远程管理建议通过 SSH 隧道，或使用 HTTPS 反代并限制可信来源。

如果使用 OpenCode，可结合 [OpenCode 模型配置](../../tools/opencode/模型配置) 设置 OpenAI 兼容提供商，将 `baseURL` 指向 CLIProxyAPI，并登记代理提供的模型 ID。

## 文档清单

| 文档 | 说明 |
| --- | --- |
| [Docker 部署与插件启用](../../../docker/deployments/CLIProxyAPI部署) | Compose 部署、在线管理面板、远程访问安全、插件商店与请求验证 |
| [OpenCode 模型配置](../../tools/opencode/模型配置) | 在编码工具中配置兼容 API 与模型 |

建议先完成部署教程中的模型请求验证，再连接日常客户端，最后按实际需求安装插件。

## 官方资料

- [CLIProxyAPI 官方仓库](https://github.com/router-for-me/CLIProxyAPI)
- [官方文档](https://help.router-for.me/)
- [v8 管理 API](https://help.router-for.me/management/apiv8.html)
- [官方插件商店目录](https://github.com/router-for-me/CLIProxyAPI-Plugins-Store)
