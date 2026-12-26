export default {
  routes: [
    {
      method: 'POST',
      path: '/reports/submit',
      handler: 'report.submit',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/reports',
      handler: 'report.list',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/reports/resolve',
      handler: 'report.resolve',
      config: { policies: [] },
    },
  ],
};
