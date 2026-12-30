/**
 * 自定义路由文件名以 01- 开头，保证在核心路由之前注册，
 * 避免 /tags/:slug/contents 被 /tags/:id 吞掉。
 */
export default {
  routes: [
    // trending 必须排在 /tags/:slug/contents 之前，否则 "trending" 会被当成 slug
    {
      method: 'GET',
      path: '/tags/trending',
      handler: 'tag.trending',
      config: { auth: false, policies: [] },
    },
    {
      method: 'GET',
      path: '/tags/:slug/contents',
      handler: 'tag.getContents',
      config: { auth: false, policies: [] },
    },
  ],
};
