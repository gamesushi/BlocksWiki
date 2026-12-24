/**
 * 拉黑控制器（无核心 CRUD 路由，只暴露自定义动作）。
 *
 *   POST /user-blocks/toggle  拉黑 / 取消拉黑某人
 *   GET  /user-blocks/mine    我的屏蔽名单
 *
 * 拉黑时顺手切断已有的关注关系（双向）—— 留着关注关系不合语义：
 * 「我屏蔽了他，但他还在关注我、还能在关注流里看到我」不是用户预期的结果。
 */
import { blockedNamesOf, pairKeyOf, syncBlockedNames } from '../../../utils/user-blocks';

/** 解除两人之间任一方向的关注（拉黑时调用） */
async function severFollows(strapi: any, aId: number, bId: number) {
  for (const [fromId, toId] of [
    [aId, bId],
    [bId, aId],
  ]) {
    const from = await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { id: fromId },
      populate: { following: { select: ['id', 'username'] } },
    });
    const current: any[] = from?.following ?? [];
    if (!current.some((u) => u.id === toId)) continue;

    const nextIds = current.filter((u) => u.id !== toId).map((u) => u.id);
    await strapi.db.query('plugin::users-permissions.user').update({
      where: { id: fromId },
      data: {
        following: nextIds.length ? nextIds : [],
        followingNames: current.filter((u) => u.id !== toId).map((u) => u.username),
      },
    });
    const target = await strapi.db
      .query('plugin::users-permissions.user')
      .findOne({ where: { id: toId }, select: ['followerCount'] });
    await strapi.db.query('plugin::users-permissions.user').update({
      where: { id: toId },
      data: { followerCount: Math.max(0, (target?.followerCount ?? 1) - 1) },
    });
  }
}

export default {
  /** POST /user-blocks/toggle { username, action: 'block' | 'unblock' } */
  async toggle(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能屏蔽用户。');

    const { username, action } = ctx.request.body ?? {};
    if (typeof username !== 'string' || (action !== 'block' && action !== 'unblock')) {
      return ctx.badRequest('username 与 action（block|unblock）必填。');
    }
    if (username === user.username) return ctx.badRequest('不能屏蔽自己。');

    const target = await strapi.db
      .query('plugin::users-permissions.user')
      .findOne({ where: { username }, select: ['id', 'username'] });
    if (!target) return ctx.badRequest('该用户不存在。');

    const pairKey = pairKeyOf(user.id, target.id);
    const existing = await strapi.db
      .query('api::user-block.user-block')
      .findOne({ where: { pairKey }, select: ['id'] });

    if (action === 'block') {
      if (!existing) {
        try {
          await strapi.documents('api::user-block.user-block').create({
            data: {
              blockerId: user.id,
              blockerName: user.username,
              blockedId: target.id,
              blockedName: target.username,
              pairKey,
            },
          });
        } catch (err: any) {
          // 唯一索引并发兜底：已经有了就当成功
          if (!String(err?.message).includes('unique') && err?.code !== '23505') throw err;
        }
        await severFollows(strapi, user.id, target.id);
      }
    } else if (existing) {
      await strapi.db.query('api::user-block.user-block').delete({ where: { id: existing.id } });
    }

    const blockedNames = await syncBlockedNames(strapi, user.id);
    return { data: { username, blocked: action === 'block', blockedNames } };
  },

  /** GET /user-blocks/mine —— 设置页的屏蔽名单 */
  async mine(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    return { data: await blockedNamesOf(strapi, user.id) };
  },
};
