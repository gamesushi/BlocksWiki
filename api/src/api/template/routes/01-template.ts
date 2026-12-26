/**
 * 分类模板（无内容类型，纯定义 + 聚合查询）。
 *   GET /templates                 —— 已启用的模板定义（前端据此渲染表单、详情卡、筛选）
 *   GET /templates/:key/facets     —— 某模板下的筛选项与计数（子分类、品牌、地区）
 */
export default {
  routes: [
    {
      method: 'GET',
      path: '/templates',
      handler: 'template.list',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/templates/:key/facets',
      handler: 'template.facets',
      config: { policies: [] },
    },
  ],
};
