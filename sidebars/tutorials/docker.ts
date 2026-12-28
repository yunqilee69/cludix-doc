import type {SidebarConfig} from '../index';

const dockerSidebar: SidebarConfig = [
  {
    type: 'doc',
    id: 'tutorials/docker/index',
    label: 'Docker',
  },
  {
    type: 'doc',
    id: 'tutorials/docker/docker-config',
    label: 'Docker 配置',
  },
  {
    type: 'doc',
    id: 'tutorials/docker/Docker数据存储与迁移',
    label: 'Docker 数据存储与迁移',
  },
  {
    type: 'doc',
    id: 'tutorials/docker/容器挂载权限',
    label: '容器挂载目录权限',
  },
  {
    type: 'category',
    label: '安装 Docker',
    link: {
      type: 'doc',
      id: 'tutorials/docker/install-docker/index',
    },
    items: [
      {
        type: 'doc',
        id: 'tutorials/docker/install-docker/Debian13离线安装Docker',
        label: 'Debian13 离线安装 Docker',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/install-docker/RockyLinux安装Docker',
        label: 'Rocky Linux 安装 Docker',
      },
    ],
  },
  {
    type: 'category',
    label: '容器部署',
    link: {
      type: 'doc',
      id: 'tutorials/docker/deployments/index',
    },
    items: [
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Bifrost部署',
        label: 'Bifrost',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/CLIProxyAPI部署',
        label: 'CLIProxyAPI（启用插件）',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/DeerFlow部署',
        label: 'DeerFlow',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Dufs部署',
        label: 'Dufs',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/DockerRegistry部署',
        label: 'Docker Registry',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/DockerRegistryBrowser部署',
        label: 'Docker Registry Browser',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Filebrowser部署',
        label: 'Filebrowser',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Harbor部署',
        label: 'Harbor',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Jellyfin部署',
        label: 'Jellyfin',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Jellyseerr部署',
        label: 'Jellyseerr',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Jenkins部署',
        label: 'Jenkins',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Milvus部署',
        label: 'Milvus',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/MinIO部署',
        label: 'MinIO',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/MySQL部署',
        label: 'MySQL',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Nacos部署',
        label: 'Nacos',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/NewAPI部署',
        label: 'NewAPI',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Nexus部署',
        label: 'Nexus',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Nginx部署',
        label: 'Nginx',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/OpenList部署',
        label: 'OpenList',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Portainer部署',
        label: 'Portainer',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/PostgreSQL18部署',
        label: 'PostgreSQL 18',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/PostgreSQL主备复制配置说明',
        label: 'PostgreSQL 主备配置',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/PostgreSQL17部署',
        label: 'PostgreSQL 17',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/Redis部署',
        label: 'Redis',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/RocketMQ部署',
        label: 'RocketMQ',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/deployments/XXL-Job部署',
        label: 'XXL-Job',
      },
    ],
  },
  {
    type: 'category',
    label: '使用文档',
    link: {
      type: 'doc',
      id: 'tutorials/docker/usage/index',
    },
    items: [
      {
        type: 'doc',
        id: 'tutorials/docker/usage/DockerBuildx使用说明',
        label: 'Docker Buildx 使用说明',
      },
      {
        type: 'doc',
        id: 'tutorials/docker/usage/GHCR上传指南',
        label: 'GHCR 上传指南',
      },
    ],
  },
];

export default dockerSidebar;
