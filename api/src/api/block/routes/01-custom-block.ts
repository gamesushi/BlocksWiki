/**
 * 自定义路由先于核心 /blocks/:id 注册，避免 :id 吞掉 /description 后缀。
 */
export default {
  routes: [
    {
      method: 'PUT',
      path: '/blocks/:id/description',
      handler: 'block.updateDescription',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/blocks/:id/stance',
      handler: 'block.setStance',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/blocks/:id/usages',
      handler: 'block.usages',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/blocks/:id/revisions',
      handler: 'block.revisions',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/blocks/:id/revisions/:version',
      handler: 'block.revisionDetail',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/blocks/:id/revert',
      handler: 'block.revert',
      config: { policies: [] },
    },
  ],
};
