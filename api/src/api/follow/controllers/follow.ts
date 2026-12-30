/**
 * Follow controller（无 content-type 的纯自定义 API）。
 * 关注用户 / 关注频道，维护 M2M 关系 + followingNames 反规范化 + followerCount 计数。
 * user→user 关系在 API 响应里会被 sanitize，故 followingNames/followerCount 是前端判断"是否已关注"和展示计数的可靠来源。
 */
import { canViewPrivateChannel } from '../../connection/controllers/connection';
import { notify } from '../../../utils/notify';
import { eitherBlocked } from '../../../utils/user-blocks';

export default {
  async followUser(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    const { username, action } = ctx.request.body ?? {};
    if (typeof username !== 'string' || (action !== 'follow' && action !== 'unfollow')) {
      return ctx.badRequest('username 与 action（follow|unfollow）必填。');
    }
    if (username === user.username) return ctx.badRequest('不能关注自己。');

    const target = await strapi
      .query('plugin::users-permissions.user')
      .findOne({ where: { username }, populate: { followers: { select: ['id'] } } });
    if (!target) return ctx.badRequest('该用户不存在。');
    // 存在屏蔽时不允许建立关注；取消关注永远放行，否则拉黑后双方都解不开旧关系
    if (action === 'follow' && (await eitherBlocked(strapi, user.id, target.id))) {
      return ctx.forbidden('你与该用户之间存在屏蔽，无法关注。');
    }

    const me = await strapi
      .query('plugin::users-permissions.user')
      .findOne({ where: { id: user.id }, populate: { following: { select: ['id', 'username'] } } });
    const currentIds: number[] = (me.following ?? []).map((u: any) => u.id);
    const already = currentIds.includes(target.id);

    let nextIds: number[];
    if (action === 'follow') {
      if (already) return { data: { username, following: true, changed: false } };
      nextIds = [...currentIds, target.id];
    } else {
      if (!already) return { data: { username, following: false, changed: false } };
      nextIds = currentIds.filter((id) => id !== target.id);
    }

    const nextUsers = await strapi
      .query('plugin::users-permissions.user')
      .findMany({ where: { id: { $in: nextIds.length ? nextIds : [-1] } }, select: ['username'] });
    const followingNames = nextUsers.map((u: any) => u.username);

    await strapi
      .query('plugin::users-permissions.user')
      .update({ where: { id: user.id }, data: { following: nextIds, followingNames } });

    const delta = action === 'follow' ? 1 : -1;
    await strapi.query('plugin::users-permissions.user').update({
      where: { id: target.id },
      data: { followerCount: Math.max(0, (target.followerCount ?? 0) + delta) },
    });

    if (action === 'follow') {
      await notify(strapi, { recipientName: username, actorName: user.username, type: 'follow_user' });
    }

    return { data: { username, following: action === 'follow', changed: true, followingNames } };
  },

  async followChannel(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    const { channelId, action } = ctx.request.body ?? {};
    if (typeof channelId !== 'string' || (action !== 'follow' && action !== 'unfollow')) {
      return ctx.badRequest('channelId 与 action（follow|unfollow）必填。');
    }

    const channel = await strapi.documents('api::channel.channel').findOne({
      documentId: channelId,
      fields: ['id', 'visibility', 'ownerName', 'collaboratorNames', 'followerCount', 'title', 'slug'],
    });
    if (!channel) return ctx.notFound('频道不存在。');
    if (!canViewPrivateChannel(channel as any, user.username)) {
      return ctx.forbidden('无权关注该私密频道。');
    }

    const me = await strapi.query('plugin::users-permissions.user').findOne({
      where: { id: user.id },
      populate: { followedChannels: { select: ['id'] } },
    });
    const currentIds: number[] = (me.followedChannels ?? []).map((c: any) => c.id);
    const already = currentIds.includes((channel as any).id);

    let nextIds: number[];
    if (action === 'follow') {
      if (already) return { data: { channelId, following: true, changed: false } };
      nextIds = [...currentIds, (channel as any).id];
    } else {
      if (!already) return { data: { channelId, following: false, changed: false } };
      nextIds = currentIds.filter((id) => id !== (channel as any).id);
    }

    await strapi
      .query('plugin::users-permissions.user')
      .update({ where: { id: user.id }, data: { followedChannels: nextIds } });

    const delta = action === 'follow' ? 1 : -1;
    await strapi.documents('api::channel.channel').update({
      documentId: channelId,
      data: { followerCount: Math.max(0, ((channel as any).followerCount ?? 0) + delta) },
    });

    if (action === 'follow') {
      await notify(strapi, {
        recipientName: (channel as any).ownerName,
        actorName: user.username,
        type: 'follow_channel',
        targetChannelSlug: (channel as any).slug,
        targetChannelTitle: (channel as any).title,
      });
    }

    return { data: { channelId, following: action === 'follow', changed: true } };
  },

  /**
   * GET /follow/list?username=&kind=followers|following&page=
   *
   * 关注/粉丝列表。公开可读 —— 个人页本来就是公开的，把数字做成可点击的列表
   * 不引入新的信息暴露面。已注销（deactivated）的账号不列出。
   */
  async list(ctx: any) {
    const { username, kind } = ctx.query as any;
    const page = Math.max(1, parseInt((ctx.query as any).page ?? '1', 10) || 1);
    const pageSize = 30;
    if (typeof username !== 'string' || !username) return ctx.badRequest('username 必填。');
    if (kind !== 'followers' && kind !== 'following') {
      return ctx.badRequest('kind 必须是 followers 或 following。');
    }

    const target = await strapi.query('plugin::users-permissions.user').findOne({
      where: { username },
      populate: {
        [kind]: { select: ['id', 'username', 'displayName', 'avatarUrl', 'bio', 'deactivated'] },
      },
    });
    if (!target) return ctx.notFound('该用户不存在。');

    const all = ((target as any)[kind] ?? []).filter((u: any) => !u.deactivated);
    const start = (page - 1) * pageSize;
    return {
      data: all.slice(start, start + pageSize).map((u: any) => ({
        username: u.username,
        displayName: u.displayName ?? null,
        avatarUrl: u.avatarUrl ?? null,
        bio: u.bio ?? null,
      })),
      meta: { pagination: { page, pageSize, total: all.length } },
    };
  },
};
