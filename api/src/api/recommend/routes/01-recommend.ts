export default {
  routes: [
    {
      method: 'GET',
      path: '/recommend',
      handler: 'recommend.get',
      config: { policies: [] },
    },
  ],
};
