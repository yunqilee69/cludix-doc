import type {SidebarConfig} from '../index';

// 按阅读旅程组织：入门 -> 模块指南 -> 配置说明 -> 进阶
// - 入门：项目简介、快速开始（nebula-template fork 使用）、设计说明
// - 模块指南：各模块能力边界与接入方式（overview / business-capabilities / usage-guide）
// - 配置说明：各模块 configuration 集中查阅
// - 进阶：设计实现与数据表（design-and-implementation / ddl）、规范说明、发布管理
// 接口文档已从站点移除，改由 nebula 后端运行时 OpenAPI 文档（doc.html）承接
const nebulaSidebar: SidebarConfig = [
  {
    type: 'category',
    label: '入门',
    items: [
      {
        type: 'doc',
        id: 'projects/nebula/index',
        label: '项目简介',
      },
      'projects/nebula/quick-start',
      {
        type: 'category',
        label: '设计说明',
        link: {
          type: 'doc',
          id: 'projects/nebula/design/index',
        },
        items: [
          'projects/nebula/design/layered-design',
          'projects/nebula/design/package-design',
          'projects/nebula/design/crypto',
          'projects/nebula/design/internal-service-auth',
          'projects/nebula/design/multitenancy-plan',
          'projects/nebula/design/observability-plan',
          'projects/nebula/design/i18n-runtime',
          'projects/nebula/design/i18n-runtime-plan',
        ],
      },
    ],
  },
  {
    type: 'category',
    label: '模块指南',
    items: [
      {
        type: 'category',
        label: 'Auth 模块',
        link: {
          type: 'doc',
          id: 'projects/nebula/auth/index',
        },
        items: [
          'projects/nebula/auth/overview',
          'projects/nebula/auth/business-capabilities',
          'projects/nebula/auth/usage-guide',
          'projects/nebula/auth/client-scope',
        ],
      },
      {
        type: 'category',
        label: 'Dict 模块',
        link: {
          type: 'doc',
          id: 'projects/nebula/dict/index',
        },
        items: [
          'projects/nebula/dict/overview',
          'projects/nebula/dict/business-capabilities',
          'projects/nebula/dict/usage-guide',
        ],
      },
      {
        type: 'category',
        label: 'Param 模块',
        link: {
          type: 'doc',
          id: 'projects/nebula/param/index',
        },
        items: [
          'projects/nebula/param/overview',
          'projects/nebula/param/business-capabilities',
          'projects/nebula/param/usage-guide',
        ],
      },
      {
        type: 'category',
        label: 'Storage 模块',
        link: {
          type: 'doc',
          id: 'projects/nebula/storage/index',
        },
        items: [
          'projects/nebula/storage/overview',
          'projects/nebula/storage/business-capabilities',
          'projects/nebula/storage/usage-guide',
          'projects/nebula/storage/content-enhancements',
          'projects/nebula/storage/upload-policy-design',
        ],
      },
      {
        type: 'category',
        label: 'Frontend 模块',
        link: {
          type: 'doc',
          id: 'projects/nebula/frontend/index',
        },
        items: [
          'projects/nebula/frontend/overview',
          'projects/nebula/frontend/business-capabilities',
          'projects/nebula/frontend/usage-guide',
          'projects/nebula/frontend/app-release',
          'projects/nebula/frontend/cache-page-integration',
        ],
      },
      {
        type: 'category',
        label: 'Notify 模块',
        link: {
          type: 'doc',
          id: 'projects/nebula/notify/index',
        },
        items: [
          'projects/nebula/notify/overview',
          'projects/nebula/notify/business-capabilities',
          'projects/nebula/notify/domain-language',
          'projects/nebula/notify/delivery-design',
          'projects/nebula/notify/usage-guide',
          'projects/nebula/notify/template-reference',
          'projects/nebula/notify/code-alignment',
        ],
      },
      {
        type: 'category',
        label: 'Scheduler 模块',
        link: {
          type: 'doc',
          id: 'projects/nebula/scheduler/index',
        },
        items: [
          'projects/nebula/scheduler/index',
        ],
      },
    ],
  },
  {
    type: 'category',
    label: '移动端基座',
    link: {
      type: 'doc',
      id: 'projects/nebula/mobile/index',
    },
    items: [
      'projects/nebula/mobile/overview',
      'projects/nebula/mobile/client-sdk',
      'projects/nebula/mobile/usage-guide',
    ],
  },
  {
    type: 'category',
    label: '多租户',
    link: {
      type: 'doc',
      id: 'projects/nebula/tenant/index',
    },
    items: [
      'projects/nebula/tenant/overview',
      'projects/nebula/tenant/design-and-implementation',
      'projects/nebula/tenant/business-capabilities',
      {
        type: 'doc',
        id: 'projects/nebula/tenant/usage-guide',
        label: '接入指南与登录接口',
      },
      {
        type: 'doc',
        id: 'projects/nebula/tenant/configuration',
        label: '多租户配置与升级',
      },
      'projects/nebula/tenant/ddl',
    ],
  },
  {
    type: 'category',
    label: '配置说明',
    items: [
      {
        type: 'doc',
        id: 'projects/nebula/auth/configuration',
        label: 'Auth 配置',
      },
      {
        type: 'doc',
        id: 'projects/nebula/dict/configuration',
        label: 'Dict 配置',
      },
      {
        type: 'doc',
        id: 'projects/nebula/param/configuration',
        label: 'Param 配置',
      },
      {
        type: 'doc',
        id: 'projects/nebula/storage/configuration',
        label: 'Storage 配置',
      },
      {
        type: 'doc',
        id: 'projects/nebula/frontend/configuration',
        label: 'Frontend 配置',
      },
      {
        type: 'doc',
        id: 'projects/nebula/notify/configuration',
        label: 'Notify 配置',
      },
    ],
  },
  {
    type: 'category',
    label: '进阶',
    items: [
      {
        type: 'doc',
        id: 'projects/nebula/auth/design-and-implementation',
        label: 'Auth 设计与实现',
      },
      {
        type: 'doc',
        id: 'projects/nebula/auth/ddl',
        label: 'Auth 数据表',
      },
      {
        type: 'doc',
        id: 'projects/nebula/dict/design-and-implementation',
        label: 'Dict 设计与实现',
      },
      {
        type: 'doc',
        id: 'projects/nebula/dict/ddl',
        label: 'Dict 数据表',
      },
      {
        type: 'doc',
        id: 'projects/nebula/param/design-and-implementation',
        label: 'Param 设计与实现',
      },
      {
        type: 'doc',
        id: 'projects/nebula/param/ddl',
        label: 'Param 数据表',
      },
      {
        type: 'doc',
        id: 'projects/nebula/storage/design-and-implementation',
        label: 'Storage 设计与实现',
      },
      {
        type: 'doc',
        id: 'projects/nebula/storage/ddl',
        label: 'Storage 数据表',
      },
      {
        type: 'doc',
        id: 'projects/nebula/frontend/design-and-implementation',
        label: 'Frontend 设计与实现',
      },
      {
        type: 'doc',
        id: 'projects/nebula/frontend/ddl',
        label: 'Frontend 数据表',
      },
      {
        type: 'doc',
        id: 'projects/nebula/notify/design-and-implementation',
        label: 'Notify 设计与实现',
      },
      {
        type: 'doc',
        id: 'projects/nebula/notify/ddl',
        label: 'Notify 数据表',
      },
      {
        type: 'category',
        label: '规范说明',
        link: {
          type: 'doc',
          id: 'projects/nebula/spec/index',
        },
        items: [
          'projects/nebula/spec/quality-coverage',
        ],
      },
      {
        type: 'category',
        label: '发布管理',
        link: {
          type: 'doc',
          id: 'projects/nebula/release/index',
        },
        items: [
          'projects/nebula/release/artifact-repositories',
          'projects/nebula/release/maven-central-publish',
          {
            type: 'doc',
            id: 'projects/nebula/release/changelog',
            label: '变更记录与升级注意',
          },
        ],
      },
    ],
  },
  {
    type: 'category',
    label: '扩展点与领域事件',
    link: {
      type: 'doc',
      id: 'projects/nebula/extensibility/index',
    },
    items: [
      'projects/nebula/extensibility/index',
      'projects/nebula/extensibility/hooks-events',
    ],
  },
];

export default nebulaSidebar;
