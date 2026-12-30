/**
 * Reaction 只暴露自定义动作 —— 核心 CRUD 故意不注册，
 * 避免绕过 toggle 直接写 reaction 行导致 Block 计数漂移。
 */
export default {
  routes: [
    {
      method: 'POST',
      path: '/reactions/toggle',
      handler: 'reaction.toggle',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/reactions/mine',
      handler: 'reaction.mine',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/reactions/my-list',
      handler: 'reaction.myList',
      config: { policies: [] },
    },
  ],
};
