---
title: Samba 局域网共享给 Windows
date: 2026-12-09 10:00
tags: [linux, windows, storage, configuration]
---

# Samba 局域网共享给 Windows

把 Linux 上的一个目录共享到局域网，让 Windows 资源管理器像打开本地文件夹一样读写，复制进去的文件 Windows 端立即可见、可直接拖走。协议用 SMB（Samba 实现），是 Linux ↔ Windows 文件共享的事实标准。

适合场景：内网交换文件、临时投递产物、给 Windows 机器一个「公用盘」。需要外网访问应改用 WebDAV 类方案。

## 方案选择

| 方案 | Windows 兼容性 | 免密 | 说明 |
| --- | --- | --- | --- |
| Samba（SMB） | 资源管理器原生，可映射网络驱动器 | 支持 guest | 本方案 |
| NFS | 仅 Windows 专业版及以上有客户端 | 支持 | 权限映射在 Windows 侧易踩坑 |
| WebDAV | 需挂载或第三方客户端 | 支持 | 更适合跨互联网 |
| 简易 HTTP 文件服务器 | 只能浏览器下载，不能当文件夹用 | — | 不是共享目录 |

## 一、安装

```bash
# Fedora / RHEL 系
sudo dnf install samba

# Debian / Ubuntu 系
sudo apt install samba
```

## 二、准备共享目录

```bash
# 目录归属必须与下面 force user 指定的账号一致
sudo mkdir -p <share-dir>
sudo chown <share-user>:<share-user> <share-dir>
```

注意：如果共享目录放在用户家目录下，而家目录默认是 `700`，Windows 端 guest 连目录都进不去。除了下面的 `force user`，还需要放行 SELinux 布尔值 `samba_enable_home_dirs`（见第四节）。

## 三、配置 smb.conf

编辑 `/etc/samba/smb.conf`，在 `[global]` 段补两行：

```ini
[global]
    # 免密访问的必要条件：没有它，guest 会被 security=user 直接拒绝
    map to guest = Bad User
    # 实时性：禁用 SMB2 目录租约，避免 Windows 缓存旧目录列表
    smb2 leases = no
```

末尾追加共享段：

```ini
[share]
    comment = LAN Share for Windows
    path = <share-dir>
    browseable = yes
    writable = yes
    guest ok = yes
    guest only = yes
    # guest 访问全部映射成该账号，Linux 侧复制的文件无论权限都能被 Windows 读到
    force user = <share-user>
    force group = <share-user>
    # Windows 写入的文件权限也放开，双向都不受 Linux 默认 umask 影响
    force create mode = 0666
    force directory mode = 0777
    create mask = 0666
    directory mask = 0777
    # 实时性：禁用锁缓存，Linux 本地增删后 Windows 刷新即可看到
    oplocks = no
    level2 oplocks = no
```

关键参数说明：

| 参数 | 作用 |
| --- | --- |
| `map to guest = Bad User` | 未认证用户按 guest 处理，免密的必备项 |
| `force user` | 所有访问以指定 Linux 账号身份进行，绕开文件属主/权限不一致 |
| `force create/directory mode` | 覆盖 umask，让 Windows 侧写入的文件权限对外可读 |
| `oplocks` / `smb2 leases` | 关闭服务端缓存与租约，换取变更的实时可见性 |

关闭 oplocks 会牺牲少量大文件吞吐（约 10%~20%），交换文件场景值得。

校验配置：

```bash
testparm -s
```

## 四、SELinux 与防火墙

### SELinux（Fedora / RHEL / Rocky）

共享目录在家目录下时，必须放行：

```bash
sudo setsebool -P samba_enable_home_dirs on
```

不在家目录下（如 `/srv/share`）时，给目录打 `samba_share_t` 标签：

```bash
sudo semanage fcontext -a -t samba_share_t "<share-dir>(/.*)?"
sudo restorecon -Rv <share-dir>
```

SELinux 报错的典型症状就是「服务正常、权限正常，但 Windows 端看不到文件」。

### 防火墙

```bash
# 按需只对可信网段/网口放行，不要全开
sudo firewall-cmd --permanent --zone=trusted --add-service=samba
sudo firewall-cmd --reload
```

比 firewalld 的 zone 更精确的做法是基于源网段放行：

```bash
sudo firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="<lan-cidr>" service name="samba" accept'
sudo firewall-cmd --reload
```

Windows 端访问只需要 TCP 445；老设备才用到 139。

## 五、启动服务

```bash
sudo systemctl enable --now smb.service
# 需要 NetBIOS 名称解析时再启动 nmb
sudo systemctl enable --now nmb.service
```

## 六、Windows 端访问

资源管理器地址栏输入：

```text
\\<server-ip>\share
```

常用的话右键「映射网络驱动器」固定成盘符。若之前访问失败过，Windows 会缓存连接，先清理再试：

```cmd
net use * /delete /y
```

## 七、本机验证

```bash
# 列出共享
smbclient -L //127.0.0.1 -N

# 免密进入并列出文件
smbclient //127.0.0.1/share -N -c 'ls'
```

`testparm` 通过 + `smbclient` 能列出文件，说明服务端没问题，剩下就是 Windows 端或网络路径的问题。

## 常见问题

### 1. Windows 端连不上，提示凭据错误

缺 `map to guest = Bad User`。`security = user` 默认要求认证，guest 会被直接拒绝。

### 2. 能连上，但看不到 Linux 里复制进去的文件

三处叠加检查：

1. `force user` 是否指向文件属主账号；
2. SELinux 是否放行（`samba_enable_home_dirs` 或 `samba_share_t`）；
3. 家目录或父目录权限是否让 guest 能穿过（`700` 的父目录会导致看不到）。

### 3. Linux 端删除文件后，Windows 端不刷新

SMB 不会主动把 Linux 本地变更推给 Windows，两边都要处理：

服务端（前三节的配置已包含）：

```ini
smb2 leases = no
oplocks = no
level2 oplocks = no
```

Windows 端以管理员 PowerShell 关闭客户端缓存：

```powershell
Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\LanmanWorkstation\Parameters" -Name "DirectoryCacheLifetime" -Value 0 -Type DWord
Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\LanmanWorkstation\Parameters" -Name "FileInfoCacheLifetime" -Value 0 -Type DWord
Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\LanmanWorkstation\Parameters" -Name "FileNotFoundCacheLifetime" -Value 0 -Type DWord
Restart-Service LanmanWorkstation -Force
```

处理后 Windows 端按 F5 或切换目录即可看到变更，延迟降到 1~2 秒。

### 4. 中文文件名乱码

确认客户端与服务端都使用 UTF-8，且 Windows 端没有走老的 SMB1 兼容路径；现代 Windows 10/11 默认 UTF-8，通常无需调整。

## 安全提示

guest 免密读写意味着该网段内任何设备都能读写这个目录，务必限制在可信网段，并用防火墙按源地址收敛。需要更严的场景应改为账号认证（`smbpasswd -a <user>`）并去掉 `guest ok`。

## 相关文档

- [SELinux 是什么](./SELinux是什么)
- [用户与组管理](./用户与组管理)
