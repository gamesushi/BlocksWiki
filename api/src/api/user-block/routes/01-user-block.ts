export default {
  routes: [
    {
      method: 'POST',
      path: '/user-blocks/toggle',
      handler: 'user-block.toggle',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/user-blocks/mine',
      handler: 'user-block.mine',
      config: { policies: [] },
    },
  ],
};
