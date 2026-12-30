/**
 * Reaction controller —— Block 的点赞（like）与收藏（save）。
 *
 * 无核心 CRUD 路由（reaction 的创建/删除必须经 toggle，才能同时维护 Block 计数），
 * 三个自定义动作：
 *   POST /reactions/toggle    切换我对某 Block 的 like/save，返回最新计数
 *   POST /reactions/mine      批量查询我对一批 Block 的 like/save 状态（信息流首屏一次拿全）
 *   GET  /reactions/my-list   我赞过 / 我收藏的 Block 列表（分页）
 *
 * 幂等：pairKey = `${userId}:${kind}:${blockDocumentId}`，schema unique + bootstrap 唯一索引
 * 双保险，并发重复点赞不会写出两行。
 */
import { notify } from '../../../utils/notify';
import { refreshBlockRankScore } from '../../../utils/rank-score';

const PAGE_SIZE = 24;
const COUNT_FIELD = { like: 'likeCount', save: 'saveCount' } as const;

type Kind = 'like' | 'save';

const isKind = (v: unknown): v is Kind => v === 'like' || v === 'save';

/** 我对某 Block 的这一类互动的稳定主键 */
const pairKeyOf = (userId: number, kind: Kind, blockDocumentId: string) =>
  `${userId}:${kind}:${blockDocumentId}`;

export default {
  /**
   * POST /reactions/toggle { blockId, kind }
   * 已存在则取消，不存在则新增；两条路径都同步维护 Block 的 likeCount/saveCount。
   * 点赞会通知 Block 作者，收藏不通知（收藏是私人书签语义）。
   */
  async toggle(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能互动。');

    const { blockId, kind } = ctx.request.body ?? {};
    if (typeof blockId !== 'string' || !blockId) return ctx.badRequest('blockId 必填。');
    if (!isKind(kind)) return ctx.badRequest('kind 必须是 like 或 save。');

    const block = await strapi.documents('api::block.block').findOne({
      documentId: blockId,
      fields: ['documentId', 'likeCount', 'saveCount', 'creatorName', 'hidden'],
    });
    if (!block) return ctx.notFound('Block 不存在。');
    if ((block as any).hidden) return ctx.forbidden('该内容已下架。');

    const pairKey = pairKeyOf(user.id, kind, blockId);
    const existing = await strapi.db.query('api::reaction.reaction').findOne({
      where: { pairKey },
      select: ['id', 'documentId'],
    });

    const field = COUNT_FIELD[kind];
    const current = Math.max(0, (block as any)[field] ?? 0);
    let active: boolean;
    let next: number;

    if (existing) {
      await strapi.db.query('api::reaction.reaction').delete({ where: { id: existing.id } });
      active = false;
      next = Math.max(0, current - 1);
    } else {
      try {
        await strapi.documents('api::reaction.reaction').create({
          data: { kind, userId: user.id, userName: user.username, block: blockId, blockDocumentId: blockId, pairKey },
        });
      } catch (err: any) {
        // 唯一索引撞车 = 同一用户并发点了两次，视为已生效，不重复加计数
        strapi.log.warn(`[reaction] 重复 toggle 被唯一索引拦下：${pairKey}`);
        return {
          data: {
            blockId,
            kind,
            active: true,
            likeCount: (block as any).likeCount ?? 0,
            saveCount: (block as any).saveCount ?? 0,
          },
        };
      }
      active = true;
      next = current + 1;
    }

    await strapi.documents('api::block.block').update({
      documentId: blockId,
      data: { [field]: next },
    });
    // 互动量变了，排序分跟着变（Wiki 评价槽位靠它排序）
    await refreshBlockRankScore(strapi, blockId);

    if (active && kind === 'like') {
      await notify(strapi, {
        recipientName: (block as any).creatorName,
        actorName: user.username,
        type: 'like_block',
        targetBlockId: blockId,
      });
    }

    return {
      data: {
        blockId,
        kind,
        active,
        likeCount: kind === 'like' ? next : (block as any).likeCount ?? 0,
        saveCount: kind === 'save' ? next : (block as any).saveCount ?? 0,
      },
    };
  },

  /**
   * POST /reactions/mine { blockIds: string[] }
   * 返回其中我赞过 / 收藏过的 documentId 列表。
   * 用 POST 而非 GET：信息流一屏 24 个 id 拼进 query string 太长且易被中间层截断。
   */
  async mine(ctx: any) {
    const user = ctx.state.user;
    if (!user) return { data: { liked: [], saved: [] } };

    const { blockIds } = ctx.request.body ?? {};
    if (!Array.isArray(blockIds) || blockIds.length === 0) {
      return { data: { liked: [], saved: [] } };
    }
    const ids = blockIds.filter((i: unknown) => typeof i === 'string').slice(0, 200);
    if (ids.length === 0) return { data: { liked: [], saved: [] } };

    const rows = await strapi.db.query('api::reaction.reaction').findMany({
      where: { userId: user.id, blockDocumentId: { $in: ids } },
      select: ['kind', 'blockDocumentId'],
      limit: ids.length * 2,
    });

    return {
      data: {
        liked: rows.filter((r: any) => r.kind === 'like').map((r: any) => r.blockDocumentId),
        saved: rows.filter((r: any) => r.kind === 'save').map((r: any) => r.blockDocumentId),
      },
    };
  },

  /**
   * GET /reactions/my-list?kind=like|save&page=N
   * 我赞过 / 收藏的 Block，按互动时间倒序。下架内容不返回。
   */
  async myList(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();

    const kind = (ctx.query as any).kind;
    if (!isKind(kind)) return ctx.badRequest('kind 必须是 like 或 save。');
    const page = Math.max(1, parseInt((ctx.query as any).page ?? '1', 10) || 1);

    const where = { userId: user.id, kind };
    const total = await strapi.db.query('api::reaction.reaction').count({ where });
    const rows = await strapi.db.query('api::reaction.reaction').findMany({
      where,
      orderBy: { createdAt: 'desc' },
      offset: (page - 1) * PAGE_SIZE,
      limit: PAGE_SIZE,
      select: ['blockDocumentId'],
    });

    const ids = rows.map((r: any) => r.blockDocumentId).filter(Boolean);
    if (ids.length === 0) {
      return { data: [], meta: { pagination: { page, pageSize: PAGE_SIZE, total } } };
    }

    const blocks = await strapi.documents('api::block.block').findMany({
      filters: { documentId: { $in: ids } },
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
        'hidden',
        'createdAt',
      ],
      start: 0,
      limit: PAGE_SIZE,
    });

    // 保持"按我互动的时间倒序"，而不是 Block 自己的创建序
    const byId = new Map((blocks as any[]).map((b) => [b.documentId, b]));
    const ordered = ids.map((id: string) => byId.get(id)).filter((b: any) => b && !b.hidden);

    return { data: ordered, meta: { pagination: { page, pageSize: PAGE_SIZE, total } } };
  },
};
