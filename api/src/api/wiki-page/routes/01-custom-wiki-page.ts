/**
 * 自定义路由先于核心 /wiki-pages/:id 注册。
 * /wiki-pages/tree 返回导航树（published 页；管理员含草稿）。
 */
export default {
  routes: [
    {
      method: 'GET',
      path: '/wiki-pages/tree',
      handler: 'wiki-page.tree',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/wiki-pages/:slug/opinions',
      handler: 'wiki-page.opinions',
      config: { auth: false, policies: [] },
    },
    {
      method: 'GET',
      path: '/wiki-pages/:slug/backlinks',
      handler: 'wiki-page.backlinks',
      config: { auth: false, policies: [] },
    },
    {
      method: 'GET',
      path: '/wiki-pages/:slug/revisions',
      handler: 'wiki-page.revisions',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/wiki-pages/:slug/revisions/:version',
      handler: 'wiki-page.revision',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/wiki-pages/:slug/revert',
      handler: 'wiki-page.revert',
      config: { policies: [] },
    },
  ],
};
