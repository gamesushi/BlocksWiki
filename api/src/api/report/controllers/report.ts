/**
 * Report 控制器 —— 举报 + 审核队列。
 *
 * submit：任意登录用户举报某 block/channel/comment/user（同人同目标去重，避免刷举报）。
 * list / resolve：仅 isAdmin（与 wiki 写操作一致——路由对 authenticated 开放，controller 内校验 isAdmin）。
 * resolve 的 action：
 *   - hide：对目标内容做下架（block/channel/comment 置 hidden=true；user 置 blocked=true）
 *   - restore：撤销下架
 *   - dismiss：仅改状态为 dismissed，不动内容
 */
const VALID_TYPES = ['block', 'channel', 'comment', 'user'];
const VALID_REASONS = ['spam', 'abuse', 'harassment', 'misinformation', 'copyright', 'other'];
const VALID_ACTIONS = ['hide', 'restore', 'dismiss'];

async function setHidden(strapi: any, targetType: string, targetId: string, hidden: boolean) {
  if (targetType === 'user') {
    await strapi.db
      .query('plugin::users-permissions.user')
      .update({ where: { id: parseInt(targetId, 10) }, data: { blocked: hidden } });
    return;
  }
  await strapi.documents(`api::${targetType}.${targetType}`).update({ documentId: targetId, data: { hidden } });
}

async function resolveReport(strapi: any, ctx: any) {
  const user = ctx.state.user;
  if (!user) return ctx.unauthorized();
  if (!user.isAdmin) return ctx.forbidden('仅管理员可处理举报。');

  const { reportId, action, note } = ctx.request.body ?? {};
  if (typeof reportId !== 'string' || !VALID_ACTIONS.includes(action)) {
    return ctx.badRequest('reportId 与 action(hide|restore|dismiss) 必填。');
  }
  const report = await strapi.documents('api::report.report').findOne({ documentId: reportId });
  if (!report) return ctx.notFound('举报不存在。');

  if (action === 'hide') await setHidden(strapi, report.targetType, report.targetId, true);
  else if (action === 'restore') await setHidden(strapi, report.targetType, report.targetId, false);

  const status = action === 'dismiss' ? 'dismissed' : 'resolved';
  await strapi.documents('api::report.report').update({
    documentId: reportId,
    data: {
      status,
      handledByName: user.username,
      handledAt: new Date().toISOString(),
      note: typeof note === 'string' ? note.slice(0, 2000) : '',
    },
  });
  return { data: { documentId: reportId, action, status } };
}

export default {
  /** POST /reports/submit { targetType, targetId, reason, detail } */
  async submit(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能举报。');

    const { targetType, targetId, reason, detail } = ctx.request.body ?? {};
    if (!VALID_TYPES.includes(targetType)) return ctx.badRequest('targetType 不合法。');
    if (typeof targetId !== 'string' || !targetId) return ctx.badRequest('targetId 必填。');
    if (!VALID_REASONS.includes(reason)) return ctx.badRequest('reason 不合法。');

    // 校验目标存在并抓取作者名（便于审核员快速定位）
    let targetAuthorName = '';
    if (targetType === 'block') {
      const b = await strapi.documents('api::block.block').findOne({ documentId: targetId, fields: ['creatorName'] });
      if (!b) return ctx.notFound('目标 Block 不存在。');
      targetAuthorName = (b as any).creatorName;
    } else if (targetType === 'channel') {
      const c = await strapi.documents('api::channel.channel').findOne({ documentId: targetId, fields: ['ownerName'] });
      if (!c) return ctx.notFound('目标 Channel 不存在。');
      targetAuthorName = (c as any).ownerName;
    } else if (targetType === 'comment') {
      const c = await strapi.documents('api::comment.comment').findOne({ documentId: targetId, fields: ['authorName'] });
      if (!c) return ctx.notFound('目标 Comment 不存在。');
      targetAuthorName = (c as any).authorName;
    } else if (targetType === 'user') {
      const u = await strapi.db.query('plugin::users-permissions.user').findOne({ where: { id: parseInt(targetId, 10) } });
      if (!u) return ctx.notFound('目标用户不存在。');
      targetAuthorName = (u as any).username;
    }

    // 同人同目标去重（进行中状态）
    const existing = await strapi.documents('api::report.report').findFirst({
      filters: { reporterId: user.id, targetType, targetId, status: { $in: ['pending', 'reviewing'] } },
    });
    if (existing) return { data: { documentId: (existing as any).documentId, duplicated: true } };

    const created = await strapi.documents('api::report.report').create({
      data: {
        reporterId: user.id,
        reporterName: user.username,
        targetType,
        targetId,
        targetAuthorName,
        reason,
        detail: typeof detail === 'string' ? detail.slice(0, 2000) : '',
        status: 'pending',
      },
    });
    return { data: created };
  },

  /** GET /reports?status=pending —— 审核队列（仅管理员）。 */
  async list(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    if (!user.isAdmin) return ctx.forbidden('仅管理员可查看审核队列。');

    const status = (ctx.query as any).status;
    const filters: any = {};
    if (typeof status === 'string') filters.status = status;

    const items = await strapi.documents('api::report.report').findMany({
      filters,
      sort: ['createdAt:desc'],
      limit: 100,
    });
    return { data: items };
  },

  /** POST /reports/resolve { reportId, action, note } —— 下架/恢复/驳回（仅管理员）。 */
  async resolve(ctx: any) {
    return resolveReport(strapi, ctx);
  },
};
