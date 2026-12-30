/**
 * Feed 控制器 —— For You 推荐流。
 *
 * GET /feed/for-you?page=N
 *
 * 以 Connection（"X 把 [内容] 连进 [频道]"）为活动单元，复用与 Following 流完全一致的数据，
 * 只是候选来源与排序不同：
 *   候选来源 = 我关注的人（一度）+ 我关注的人也关注的人（二度，共同关注信号）
 *            + 当图信号为空时回退到 followerCount 最高的热门用户。
 *   排序分 = 新鲜度(recency) + 互动量(engagement) + 图亲密度(affinity)。
 * 二度重叠越高（越多我关注的人也关注 TA），affinity 越高。
 *
 * 安全：复用 connection 的私密频道过滤（canViewPrivateChannel），并剔除被审核下架的内容。
 */
import { canViewPrivateChannel } from '../../connection/controllers/connection';

const PAGE_SIZE = 24;

export default {
  async forYou(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能查看推荐流。');

    const page = Math.max(1, parseInt((ctx.query as any).page ?? '1', 10) || 1);

    // 1. 我关注的人
    const me = await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { id: user.id },
      populate: { following: { fields: ['id'] } },
    });
    const meFollowing: number[] = (me?.following ?? []).map((u: any) => u.id);

    // 2. 二度关系：我关注的人也关注的人（共同关注信号）
    const secondDegree = new Map<number, number>(); // uid -> 重叠计数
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

    // 3. 候选 connector 集合；图信号为空时回退热门
    const candidateIds = new Set<number>([...meFollowing, ...secondDegree.keys()]);
    if (candidateIds.size === 0) {
      const popular = await strapi.db.query('plugin::users-permissions.user').findMany({
        where: { id: { $ne: user.id } },
        orderBy: { followerCount: 'desc' },
        limit: 30,
        select: ['id'],
      });
      for (const u of popular as any[]) candidateIds.add(u.id);
    }
    if (candidateIds.size === 0) {
      return { data: [], meta: { pagination: { page, pageSize: PAGE_SIZE, total: 0 } } };
    }

    // 4. 拉取候选 connector 的近期连结活动（窗口采样，内存打分）
    const conns = await strapi.documents('api::connection.connection').findMany({
      filters: { connector: { id: { $in: [...candidateIds] } } },
      sort: ['createdAt:desc'],
      limit: 200,
      populate: {
        block: {
          fields: [
            'documentId',
            'excerpt',
            'coverImageUrl',
            'blockType',
            'creatorName',
            'sourceUrl',
            'connectionCount',
            'commentCount',
            'likeCount',
            'saveCount',
            'stance',
            'hidden',
          ],
        },
        channel: { fields: ['documentId', 'title', 'slug', 'visibility', 'ownerName', 'collaboratorNames', 'hidden'] },
        contentChannel: { fields: ['documentId', 'title', 'slug', 'visibility', 'ownerName', 'collaboratorNames', 'hidden'] },
        connector: { fields: ['id', 'username'] },
      },
    });

    // 5. 过滤无权限的私密频道 + 被下架内容 + 客观词条
    //    （客观词条由 Wiki 维护，不参与推荐 —— 它没有"新鲜度"语义，也不该跟社区内容抢位置）
    const visible = (conns as any[]).filter(
      (c) =>
        canViewPrivateChannel(c.channel, user.username) &&
        canViewPrivateChannel(c.contentChannel, user.username) &&
        !c.block?.hidden &&
        !c.channel?.hidden &&
        !c.contentChannel?.hidden &&
        c.block?.stance !== 'objective'
    );

    // 6. 打分排序
    const now = Date.now();
    const scored = visible.map((c: any) => {
      const hours = (now - new Date(c.createdAt).getTime()) / 3_600_000;
      const recency = 1 / (1 + hours / 24);
      const engagement = (c.block?.connectionCount ?? 0) + (c.block?.commentCount ?? 0) * 0.5;
      const isFirst = meFollowing.includes(c.connector?.id);
      const overlap = c.connector?.id != null ? secondDegree.get(c.connector.id) ?? 0 : 0;
      const affinity = isFirst ? 1.0 : 0.3 * overlap;
      const score = recency * 1.0 + engagement * 0.05 + affinity * 1.2;
      return { c, score };
    });
    scored.sort((a, b) => b.score - a.score);

    // 7. 分页
    const start = (page - 1) * PAGE_SIZE;
    const slice = scored.slice(start, start + PAGE_SIZE).map((s) => s.c);
    return {
      data: slice,
      meta: { pagination: { page, pageSize: PAGE_SIZE, total: scored.length } },
    };
  },
};
