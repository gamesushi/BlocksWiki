export default {
  routes: [
    {
      method: 'GET',
      path: '/feed/for-you',
      handler: 'feed.forYou',
      config: { policies: [] },
    },
  ],
};
