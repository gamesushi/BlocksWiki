/**
 * 关注/粉丝列表。auth: false —— 个人页本来就是公开的，
 * 把上面的数字做成可点击的列表不引入新的信息暴露面。
 */
export default {
  routes: [
    {
      method: 'GET',
      path: '/follow/list',
      handler: 'follow.list',
      config: { auth: false, policies: [] },
    },
  ],
};
