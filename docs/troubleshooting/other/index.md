---
title: 其他
date: 2026-07-21 23:00
tags: [troubleshooting, guide]
---
# 其他

本目录收录不属于特定技术分类的安装、设备与软件问题排查文档。

## 文档清单

| 文档 | 说明 |
| --- | --- |
| [小米手机安装 RustDesk 被拦截的解决方法](./小米手机安装RustDesk失败) | 处理高风险应用安装拦截、USB 调试与 ADB 授权失败。 |
| [Codex 中 Node 与 Java 命令找不到的解决方法](./Codex中Node与Java命令找不到) | 处理 NVM、SDKMAN! 配置未传递到 Codex 子进程的问题。 |
| [Fedora 关闭 zram 改用磁盘 swapfile 调优](./Fedora关闭zram改用磁盘swapfile) | 处理内存紧张、zram 占物理内存、swappiness 被 tuned 压低的问题。 |

## 使用建议

1. 先确认 APK 来自可信的官方发布渠道。
2. 按照文档开启 USB 调试并完成电脑 RSA 授权后，再执行 ADB 安装。
3. Codex 中缺少 Node.js 或 Java 命令时，按 [Codex 中 Node 与 Java 命令找不到的解决方法](./Codex中Node与Java命令找不到) 检查启动环境。
4. 多开 IDE 后内存紧张、swap 经常写满时，按 [Fedora 关闭 zram 改用磁盘 swapfile 调优](./Fedora关闭zram改用磁盘swapfile) 调整 swap 策略。
