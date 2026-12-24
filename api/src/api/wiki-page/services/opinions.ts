/**
 * Wiki 主观评价槽位的查询实现。
 *
 * 槽位存的不是内容，是一条查询描述（从哪个 tag / channel 取、取多少）。
 * 编排一次之后排名自己会变 —— 新发的高赞评价能自动进来，管理员不用天天维护。
 *
 * 排序依据是 Block.rankScore（见 utils/rank-score.ts），走 idx_block_rank 索引，
 * 不把候选全捞进内存再排。
 */
import { canViewPrivateChannel } from '../../connection/controllers/connection';

export const OPINION_PAGE_SIZE = 10;
export const DEFAULT_TOP_N = 1;
export const DEFAULT_MAX = 20;

export type OpinionSource =
  | { kind: 'tag'; slug: string }
  | { kind: 'channel'; channelId: string };

export type OpinionsItem = {
  type: 'opinions';
  heading?: string;
  source: OpinionSource;
  topN?: number;
  max?: number;
};

/** 评价卡片需要的字段。与信息流卡片刻意保持一致，署名/互动/溯源缺一不可。 */
const OPINION_FIELDS = [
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
  'rankScore',
  'createdAt',
];

export function isOpinionsItem(it: any): it is OpinionsItem {
  if (!it || it.type !== 'opinions') return false;
  const src = it.source;
  if (!src || typeof src !== 'object') return false;
  if (src.kind === 'tag') return typeof src.slug === 'string' && !!src.slug;
  if (src.kind === 'channel') return typeof src.channelId === 'string' && !!src.channelId;
  return false;
}

/** 槽位的取数上限（编排时可调，这里兜住非法值） */
export function slotLimits(item: OpinionsItem): { topN: number; max: number } {
  const topN = Number.isInteger(item.topN) ? Math.min(10, Math.max(1, item.topN!)) : DEFAULT_TOP_N;
  const max = Number.isInteger(item.max) ? Math.min(100, Math.max(topN, item.max!)) : DEFAULT_MAX;
  return { topN, max };
}

function sourceFilters(source: OpinionSource): Record<string, unknown> {
  if (source.kind === 'tag') return { tags: { slug: { $eq: source.slug } } };
  // 频道来源：走 block→connection→channel 的关系过滤，不用手动 join
  return { connections: { channel: { documentId: { $eq: source.channelId } } } };
}

/**
 * 取一个槽位的评价，按 rankScore 倒序。
 *
 * 只取主观内容：客观词条是这一页的正文，不该再作为"别人的看法"出现一遍。
 * 被下架内容对普通用户不可见；频道来源还要校验私密可见性，
 * 否则可以靠 Wiki 槽位反推私密频道里有什么。
 */
export async function fetchOpinions(
  strapi: any,
  item: OpinionsItem,
  opts: { page: number; pageSize?: number; username?: string; isAdmin?: boolean }
): Promise<{ blocks: any[]; total: number }> {
  const { max } = slotLimits(item);
  const pageSize = opts.pageSize ?? OPINION_PAGE_SIZE;
  const page = Math.max(1, opts.page);

  // 频道来源先校验可见性：无权看的频道直接返回空，不泄露里面有多少内容
  if (item.source.kind === 'channel') {
    const channel = await strapi.documents('api::channel.channel').findOne({
      documentId: item.source.channelId,
      fields: ['documentId', 'visibility', 'ownerName', 'collaboratorNames', 'hidden'],
    });
    if (!channel) return { blocks: [], total: 0 };
    if (!canViewPrivateChannel(channel as any, opts.username)) return { blocks: [], total: 0 };
    if ((channel as any).hidden && !opts.isAdmin) return { blocks: [], total: 0 };
  }

  const filters: Record<string, unknown> = {
    ...sourceFilters(item.source),
    stance: { $eq: 'subjective' },
    ...(opts.isAdmin ? {} : { hidden: { $ne: true } }),
  };

  // 槽位总量以 max 为上界：槽位是"精选前若干条"，不是无限翻的列表
  const matched = await strapi.documents('api::block.block').count({ filters });
  const total = Math.min(matched, max);
  if (total === 0) return { blocks: [], total: 0 };

  const offset = (page - 1) * pageSize;
  if (offset >= total) return { blocks: [], total };

  const blocks = await strapi.documents('api::block.block').findMany({
    filters,
    // rankScore 相同时用 createdAt 兜底，保证分页顺序稳定（否则翻页会出现重复/漏项）
    sort: ['rankScore:desc', 'createdAt:desc'],
    fields: OPINION_FIELDS,
    start: offset,
    limit: Math.min(pageSize, total - offset),
  });

  return { blocks: blocks as any[], total };
}
