export default {
  routes: [
    {
      method: 'POST',
      path: '/dm/start',
      handler: 'dm.start',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/dm/conversations',
      handler: 'dm.conversations',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/dm/thread',
      handler: 'dm.thread',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/dm/send',
      handler: 'dm.send',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/dm/unread-count',
      handler: 'dm.unreadCount',
      config: { policies: [] },
    },
  ],
};
