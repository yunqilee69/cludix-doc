import type {SidebarConfig} from '../index';

const linuxSidebar: SidebarConfig = [
  {
    type: 'doc',
    id: 'tutorials/linux/index',
    label: 'Linux',
  },
  {
    type: 'category',
    label: 'Debian 配置',
    items: [
      {
        type: 'doc',
        id: 'tutorials/linux/debian-base-config/index',
        label: 'Debian 基础配置',
      },
      {
        type: 'doc',
        id: 'tutorials/linux/debian-static-ip/index',
        label: 'Debian 静态 IP',
      },
      {
        type: 'doc',
        id: 'tutorials/linux/Debian12笔记本合盖不休眠',
        label: 'Debian12 合盖不休眠',
      },
    ],
  },
  {
    type: 'category',
    label: '虚拟化与安装',
    items: [
      {
        type: 'doc',
        id: 'tutorials/linux/create-debian-boot-usb/index',
        label: '创建 Debian 启动盘',
      },
      {
        type: 'doc',
        id: 'tutorials/linux/vmware-usb-debian/index',
        label: 'VMware 安装 Debian',
      },
    ],
  },
  {
    type: 'category',
    label: '开发环境',
    items: [
      {
        type: 'doc',
        id: 'tutorials/linux/nvm-nodejs/index',
        label: 'NVM 安装 Node.js',
      },
      {
        type: 'doc',
        id: 'tutorials/linux/Linux安装Homebrew',
        label: '安装 Homebrew',
      },
      {
        type: 'doc',
        id: 'tutorials/linux/kitty/index',
        label: 'kitty 终端配置',
      },
      {
        type: 'doc',
        id: 'tutorials/linux/tmux使用指南',
        label: 'tmux 使用指南',
      },
    ],
  },
  {
    type: 'doc',
    id: 'tutorials/linux/Fedora桌面必备工具与配置',
    label: 'Fedora 桌面必备工具与配置',
  },
  {
    type: 'doc',
    id: 'tutorials/linux/Fedora安装腾讯会议',
    label: 'Fedora 安装腾讯会议',
  },
  {
    type: 'doc',
    id: 'tutorials/linux/Flatpak介绍与国内源',
    label: 'Flatpak 与国内源',
  },
  {
    type: 'doc',
    id: 'tutorials/linux/用户与组管理',
    label: '用户与组管理',
  },
  {
    type: 'doc',
    id: 'tutorials/linux/SELinux是什么',
    label: 'SELinux 是什么',
  },
  {
    type: 'doc',
    id: 'tutorials/linux/Samba局域网共享',
    label: 'Samba 局域网共享给 Windows',
  },
  {
    type: 'doc',
    id: 'tutorials/linux/服务器配置vnc',
    label: '服务器配置 VNC',
  },
  {
    type: 'doc',
    id: 'tutorials/linux/SSH免密登录',
    label: 'SSH 免密登录',
  },
];

export default linuxSidebar;
