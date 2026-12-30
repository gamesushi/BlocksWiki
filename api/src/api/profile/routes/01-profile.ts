export default {
  routes: [
    {
      method: 'PUT',
      path: '/profile/me',
      handler: 'profile.updateMe',
      config: { policies: [] },
    },
    {
      method: 'PUT',
      path: '/profile/email',
      handler: 'profile.updateEmail',
      config: { policies: [] },
    },
    {
      // 用 POST 而不是 DELETE：Strapi/Koa 不解析 DELETE 的请求体，
      // 而注销要带密码与用户名确认 —— 走 DELETE 的话这两个字段永远是 undefined。
      // （项目里既有的约定：自定义动作一律 POST。）
      method: 'POST',
      path: '/profile/delete',
      handler: 'profile.deleteMe',
      config: { policies: [] },
    },
  ],
};
