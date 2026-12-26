/**
 * Tag controller — 核心 CRUD（find/findOne/create 经 RBAC 授权，见 src/index.ts bootstrap）。
 * 自定义 getContents：按 slug 返回标签及其可见的 Blocks / Channels，私密频道按
 * canViewPrivateChannel 过滤，避免通过标签反推私密频道存在。
 * 自定义 trending：按 blockCount 取热门话题榜（blockCount 由 bootstrap 以关系表为准回填）。
 */
import { factories } from '@strapi/strapi';
import { canViewPrivateChannel } from '../../connection/controllers/connection';

const BLOCK_PAGE_SIZE = 24;

export default factories.createCoreController('api::tag.tag', ({ strapi }) => ({
  /**
   * GET /tags/trending?limit=N
   * 热门话题榜：按挂载的 Block 数倒序。公开可读 —— 只暴露计数，不暴露具体内容。
   */
  async trending(ctx) {
    const limit = Math.min(50, Math.max(1, parseInt((ctx.query as any).limit ?? '20', 10) || 20));
    const tags = await strapi.documents('api::tag.tag').findMany({
      filters: { blockCount: { $gt: 0 } },
      sort: ['blockCount:desc', 'name:asc'],
      // Document Service 用 start/limit —— 传 pagination 会被静默忽略并返回全表（踩过）
      start: 0,
      limit,
      fields: ['documentId', 'name', 'slug', 'color', 'blockCount'],
    });
    return { data: tags };
  },

  /**
   * GET /tags/:slug/contents?page=N
   * 返回 { tag, blocks, channels } + blocks 的分页 meta。
   * 频道只在第 1 页返回：它是页头的固定区块，不参与信息流滚动。
   */
  async getContents(ctx) {
    const slug = ctx.params.slug;
    if (typeof slug !== 'string' || !slug) {
      return ctx.badRequest('slug 为必填。');
    }
    const page = Math.max(1, parseInt((ctx.query as any).page ?? '1', 10) || 1);

    const tag = await strapi.documents('api::tag.tag').findFirst({
      filters: { slug },
      fields: ['name', 'slug', 'color', 'description', 'blockCount'],
    });
    if (!tag) return ctx.notFound('标签不存在。');

    const username = ctx.state.user?.username;
    const isAdmin = !!ctx.state.user?.isAdmin;

    // 显式查询（v5 关系 populate 不支持 pagination 键），便于私密/下架过滤与分页。
    const [blocks, channels] = await Promise.all([
      strapi.documents('api::block.block').findMany({
        filters: { tags: { slug: { $eq: slug } } },
        start: (page - 1) * BLOCK_PAGE_SIZE,
        limit: BLOCK_PAGE_SIZE,
        sort: ['createdAt:desc'],
        fields: [
          'documentId',
          'excerpt',
          'coverImageUrl',
          'creatorName',
          'connectionCount',
          'commentCount',
          'likeCount',
          'saveCount',
          'sourceUrl',
          'blockType',
          'hidden',
          'createdAt',
        ],
      }) as any,
      page === 1
        ? (strapi.documents('api::channel.channel').findMany({
            filters: { tags: { slug: { $eq: slug } } },
            start: 0,
            limit: 60,
            fields: [
              'documentId',
              'title',
              'slug',
              'description',
              'ownerName',
              'connectionCount',
              'visibility',
              'collaboratorNames',
              'hidden',
            ],
          }) as any)
        : Promise.resolve([]),
    ]);

    const visibleBlocks = (Array.isArray(blocks) ? blocks : (blocks as any)?.results ?? []).filter(
      (b: any) => isAdmin || !b.hidden
    );
    const visibleChannels = (Array.isArray(channels) ? channels : (channels as any)?.results ?? []).filter(
      (ch: any) => canViewPrivateChannel(ch, username) && (isAdmin || !ch.hidden)
    );

    return {
      data: {
        tag: {
          name: tag.name,
          slug: tag.slug,
          color: tag.color ?? null,
          description: tag.description ?? null,
          blockCount: (tag as any).blockCount ?? 0,
        },
        blocks: visibleBlocks,
        channels: visibleChannels,
      },
      meta: {
        pagination: {
          page,
          pageSize: BLOCK_PAGE_SIZE,
          // blockCount 含被下架的 block，作为"还有没有下一页"的上界足够准确
          total: (tag as any).blockCount ?? visibleBlocks.length,
        },
      },
    };
  },
}));
