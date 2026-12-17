import type {SidebarConfig} from '../index';

const networkSidebar: SidebarConfig = [
  {
    type: 'doc',
    id: 'tutorials/network/index',
    label: '网络',
  },
  {
    type: 'doc',
    id: 'tutorials/network/Debian代理配置',
    label: 'Debian 代理配置',
  },
  {
    type: 'doc',
    id: 'tutorials/network/SSL证书部署',
    label: 'SSL 证书部署',
  },
  {
    type: 'doc',
    id: 'tutorials/network/TLS证书与劫持防护',
    label: 'TLS 证书与劫持防护',
  },
  {
    type: 'doc',
    id: 'tutorials/network/DNS劫持原理与防护',
    label: 'DNS 劫持原理与防护',
  },
  {
    type: 'doc',
    id: 'tutorials/network/frp-nat/index',
    label: 'FRP 内网穿透',
  },
  {
    type: 'doc',
    id: 'tutorials/network/git-ssh/index',
    label: 'Git SSH 配置',
  },
];

export default networkSidebar;
