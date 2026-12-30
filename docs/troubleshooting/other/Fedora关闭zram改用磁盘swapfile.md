---
title: Fedora 关闭 zram 改用磁盘 swapfile 调优
date: 2026-12-30 14:21
tags: [fedora, linux, troubleshooting, storage, configuration]
---

# Fedora 关闭 zram 改用磁盘 swapfile 调优

## 问题现象

在 32G 内存的 Fedora 机器上同时打开 IDEA、VS Code 等大型 IDE，内存长期紧张：

- `free -h` 里 Swap 只有 8G（zram），而且常常被写满（`Free swap = 36kB`）；
- 触发 OOM Killer，浏览器、Node 等进程被杀；
- 内存不足时进入挂起（suspend），设备挂起失败（如 `nouveau ... pci_pm_suspend returns -12`，`[TTM] Buffer eviction failed`），甚至卡死。

## 原因分析

### zram 占用的是物理内存

Fedora 默认启用 zram-generator：`/usr/lib/systemd/zram-generator.conf` 里 `zram-size = min(ram, 8192)`，从物理内存里划出 8G 做压缩 swap。

- zram 把换出的页压缩后放回**内存**，不占磁盘；
- 压缩比取决于数据。IDE 类负载（JVM 堆、Electron 堆）通常只有 1.5~2:1，8G 逻辑容量实际要吃掉 3~5G 物理内存；
- 内存本来就紧张时，zram 等于把可用内存从 32G 降到 27G 左右；
- 内存真的耗尽时 zram 也帮不上忙，它自己也需要内存。

### 多开 + 切换的负载更适合磁盘 swap

"开一堆应用、但同时只用一个、来回切换"的场景，大量不活跃窗口的匿名页是理想的换出对象。NVMe 上 swapfile 顺序读写 3~7GB/s、随机读延迟约 100µs，切回窗口的代价是毫秒到秒级，可以接受（机械盘不能这么用）。

### swappiness 被 tuned 设成 10

`vm.swappiness` 的内核默认是 60，但在装了 tuned / power-profiles-daemon 的桌面上可能是 10：

- "性能"电源档位会被 power-profiles-daemon（tuned-ppd）映射到 tuned 的 `throughput-performance` profile；
- 该 profile 里写着 `vm.swappiness=10`（`/usr/lib/tuned/profiles/throughput-performance/tuned.conf`）；
- swappiness=10 表示尽量不换出匿名页、只丢 page cache，只有内存快满时才被迫换出 → 内存和 swap 同时见底，触发 OOM 或挂起失败。

排查命令：

```bash
sysctl vm.swappiness      # 当前生效值
tuned-adm active          # 当前 tuned profile
```

## 解决方案

### 1. 关闭 zram

写入 `/etc/systemd/zram-generator.conf`（`/etc` 下同名配置优先级高于 `/usr/lib`）：

```ini
[zram0]
zram-size = 0
```

zram-generator 中最终大小为 0 的设备会被丢弃（见 `man zram-generator.conf`）。

立即停用当前 zram 设备：

```bash
sudo systemctl stop systemd-zram-setup@zram0.service
sudo swapoff /dev/zram0
```

### 2. 创建 32G 磁盘 swapfile

btrfs 根分区不能直接 `fallocate` + `chmod` 建 swapfile，需要用 `btrfs filesystem mkswapfile`（自动设置 no-COW）：

```bash
sudo btrfs filesystem mkswapfile --size 32G /swapfile
sudo swapon /swapfile
```

`/etc/fstab` 追加：

```text
/swapfile none swap defaults 0 0
```

### 3. 调高 swappiness 并覆盖 tuned

`/etc/sysctl.d/99-swap.conf`：

```ini
vm.swappiness = 120
vm.vfs_cache_pressure = 60
```

只写 sysctl.d 不够：tuned 每次加载 / 切换 profile 都会把 swappiness 写回 10。需要覆盖 profile 本身：

```bash
sudo mkdir -p /etc/tuned/profiles/throughput-performance
sudo cp /usr/lib/tuned/profiles/throughput-performance/tuned.conf \
        /etc/tuned/profiles/throughput-performance/tuned.conf
sudo sed -i 's/^vm\.swappiness=10$/vm.swappiness=120/' \
        /etc/tuned/profiles/throughput-performance/tuned.conf
sudo tuned-adm profile throughput-performance
```

`/etc/tuned/profiles` 优先于 `/usr/lib/tuned/profiles`，改这里即可覆盖 vendor 的 profile。

### 4. 验证

```bash
swapon --show            # 应只剩 /swapfile，32G
free -h                  # Swap 行显示约 32G
sysctl vm.swappiness     # 应为 120
tuned-adm active         # throughput-performance
lsattr /swapfile         # 有 C 标志（NOCOW）
```

## 注意事项

- swappiness 建议 100~150（内核 5.8+ 支持 0~200）；设 200 会出现刚换出又换入的抖动。
- swapfile 大小建议 ≥ 内存（如 32G），空闲磁盘空间要留够。
- 较大磁盘 swap 只能缓解内存不足，解决不了驱动/内核层面的挂起失败；这类问题需要另外排查（例如关闭自动挂起、把 `mem_sleep` 改为 s2idle、升级或回退内核）。
