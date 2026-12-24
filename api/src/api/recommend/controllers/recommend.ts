/**
 * 推荐关注控制器 —— 基于关注图的共同关注 / 二度关系信号。
 *
 * GET /recommend
 * 返回 { users: [...], channels: [...] }：
 *   - users：我还没关注的人，按「我关注的人也关注 TA」的重叠数排序（共同关注），
 *            图信号为空时回退到 followerCount 最高的热门用户。
 *   - channels：公开频道中我还没关注的，按「被我关注的人关注」的重叠数排序（二度兴趣），
 *               回退按 connectionCount 热度。
 * 不返回已关注对象。所有候选均排除自己。
 */
export default {
  async get(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能获取推荐。');

    const me = await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { id: user.id },
      populate: { following: { fields: ['id'] }, followedChannels: { fields: ['id', 'documentId'] } },
    });
    const meFollowing: number[] = (me?.following ?? []).map((u: any) => u.id);
    const followedChannelIds = new Set<string>(
      ((me?.followedChannels ?? []) as any[]).map((c) => c.documentId)
    );

    // 二度用户信号
    const secondDegree = new Map<number, number>();
    if (meFollowing.length > 0) {
      const followees = await strapi.db.query('plugin::users-permissions.user').findMany({
        where: { id: { $in: meFollowing } },
        populate: { following: { fields: ['id'] } },
      });
      for (const f of followees) {
        for (const u of (f.following ?? []) as any[]) {
          const id = u.id;
          if (id === user.id || meFollowing.includes(id)) continue;
          secondDegree.set(id, (secondDegree.get(id) ?? 0) + 1);
        }
      }
    }

    let users: any[];
    if (secondDegree.size > 0) {
      const candidates = await strapi.db.query('plugin::users-permissions.user').findMany({
        where: { id: { $in: [...secondDegree.keys()] } },
        select: ['id', 'username', 'followerCount'],
        limit: 50,
      });
      users = (candidates as any[])
        .map((u) => ({
          id: u.id,
          username: u.username,
          followerCount: u.followerCount ?? 0,
          mutualScore: secondDegree.get(u.id) ?? 0,
        }))
        .sort((a, b) => b.mutualScore - a.mutualScore || b.followerCount - a.followerCount)
        .slice(0, 10);
    } else {
      const popular = await strapi.db.query('plugin::users-permissions.user').findMany({
        where: { id: { $ne: user.id } },
        orderBy: { followerCount: 'desc' },
        limit: 10,
        select: ['id', 'username', 'followerCount'],
      });
      users = (popular as any[]).map((u) => ({
        id: u.id,
        username: u.username,
        followerCount: u.followerCount ?? 0,
        mutualScore: 0,
      }));
    }

    // 频道推荐：公开 + 我未关注 + 被我关注的人关注（重叠）
    const channels = await strapi.documents('api::channel.channel').findMany({
      filters: { visibility: 'public' },
      fields: ['documentId', 'title', 'slug', 'connectionCount', 'ownerName'],
      populate: { channelFollowers: { fields: ['id'] } },
      limit: 200,
    });
    const followedSet = new Set(meFollowing);
    const channelScored = (channels as any[])
      .filter((ch) => !followedChannelIds.has(ch.documentId))
      .map((ch) => {
        const overlap = ((ch.channelFollowers ?? []) as any[]).filter((f) => followedSet.has(f.id)).length;
        return {
          documentId: ch.documentId,
          title: ch.title,
          slug: ch.slug,
          ownerName: ch.ownerName,
          connectionCount: ch.connectionCount ?? 0,
          overlap,
        };
      })
      .filter((c) => c.overlap > 0 || meFollowing.length === 0)
      .sort((a, b) => b.overlap - a.overlap || b.connectionCount - a.connectionCount)
      .slice(0, 10);

    return { data: { users, channels: channelScored } };
  },
};
