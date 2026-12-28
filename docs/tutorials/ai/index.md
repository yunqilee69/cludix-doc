---
title: AI
date: 2026-08-25 15:30
tags: [ai, agent, tutorial]
---

# AI

本目录收录 AI 开发相关文档，涵盖知识库问答、Agent 基础概念、框架选型和 Harness 工程实践。Agent 主题可搭配总览篇 [AI Agent 从 0 到 1](/blog/ai-agent-from-zero-to-one) 阅读。

## 目录简介

- **concepts**：RAG 检索增强生成、Agent 分类、执行循环、tool calling、context 与 memory
- **frameworks**：Java 框架对比（Spring AI / Spring AI Alibaba / LangChain4j / 裸调自建），附 Python 生态对照
- **harness**：工程实践——harness 设计原则、Coding Agent 拆解、编排框架机制
- **applications**：AI 应用——OpenClaw、CLIProxyAPI 等应用与模型接入服务的介绍和配置
- **tools**：AI 开发工具——OpenCode 等 AI 编码/开发工具的使用与配置
- **后续扩展**：微调与评估等主题，落地时新增子目录

## 文档清单

> 尚未落地的文档标注「规划中」，完成后转为链接并更新本清单。

### concepts

| 文档 | 说明 | 状态 |
| --- | --- | --- |
| agent分类 | 自主性光谱、workflow vs agent、架构模式（ReAct / Plan-and-Execute / Reflection / Router / Multi-Agent）、应用形态 | 规划中 |
| 执行循环 | LLM loop 逐环节拆解：上下文构造、推理、工具执行、observation 回填、终止条件 | 规划中 |
| tool-calling机制 | 模型如何表达调用意图、JSON 参数校验、引擎侧执行、工具描述设计 | 规划中 |
| context与memory | 上下文窗口即工作内存、压缩与摘要、短期上下文 vs 长期外部存储 | 规划中 |
| [RAG 检索增强生成](./concepts/RAG检索增强生成) | RAG 的定义、适用问题、知识入库与在线问答流程 | ✅ 已落地 |
| [A2UI、AG-UI 与 ChatGPT Apps](./concepts/A2UI与AG-UI) | A2UI 的界面描述、AG-UI 的事件通信、MCP Apps 与 ChatGPT Apps 的关系 | ✅ 已落地 |

### frameworks

| 文档 | 说明 | 状态 |
| --- | --- | --- |
| java框架对比 | Spring AI / Spring AI Alibaba / LangChain4j / 裸调 SDK 的定位、选型维度、tool calling 写法对比 | 规划中 |
| python生态对照 | LangChain（组件库思路）与 LangGraph（显式状态图）的设计理念，作 Java 选型参照系 | 规划中 |

### harness

| 文档 | 说明 | 状态 |
| --- | --- | --- |
| harness概念 | 包裹模型的工程外壳：为什么 demo ≠ 产品，模型决定上限、harness 决定下限 | 规划中 |
| coding-agent拆解 | 以 Claude Code / OpenCode 为例：规则注入、工具最小权限、subagent 隔离、验证闭环、审批门与沙箱 | 规划中 |
| 编排框架机制 | 图编排、状态管理与 checkpoint、HITL 人工介入、可观测性 | 规划中 |

### applications（AI 应用）

| 文档 | 说明 | 状态 |
| --- | --- | --- |
| [OpenClaw 安装与基础配置](./applications/openclaw/) | npm 安装 OpenClaw 与 Gateway、Docker 运行 Agent 隔离、初始化注意事项 | ✅ 已落地 |
| [CLIProxyAPI](./applications/cliproxyapi/) | 多提供商 API 代理、OAuth 与 API Key 接入、动态插件机制及客户端配置 | ✅ 已落地 |
| [OmniGate](../../projects/omnigate/) | OpenAI 兼容的本地 AI 网关：多提供方聚合、虚拟密钥、MCP 网关 | ✅ 已落地（项目文档） |

### tools（AI 开发工具）

| 文档 | 说明 | 状态 |
| --- | --- | --- |
| [OpenCode](./tools/opencode/) | 终端 AI 编码 agent：安装使用、模型配置、LSP/MCP/Skills 扩展、多 Agent 编排 | ✅ 已落地 |

## 使用建议

1. 先读总览篇 [AI Agent 从 0 到 1](/blog/ai-agent-from-zero-to-one) 建立全局认知
2. 裸调 SDK 手写一遍 Agent Loop（concepts 部分），理解框架包装的是什么
3. 横向对比框架（frameworks 部分），确定自己的技术栈落点
4. 带着框架使用中的困惑看 harness 部分，理解每个机制解决的真实问题
