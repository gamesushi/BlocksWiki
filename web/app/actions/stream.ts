'use server';

/**
 * 首页信息流的三档数据源，统一成 StreamPage。
 *
 *   latest    全站最新 Block（无需登录）
 *   following 我关注的人/频道的连结活动，纯时间序
 *   foryou    后端图信号排序的推荐流（/feed/for-you）
 *
 * 每页除了条目本身，还捎带这一页需要的两份"伴随数据"：
 *   - liked / saved：我对这页内容的互动状态（一次批量查完，卡片不各自发请求）
 *   - avatars：这页出现过的用户名 → 头像地址
 * 这样"加载更多"拿到的新一页是自洽的，客户端只需把三份数据分别合并。
 */
import { strapiFetch, type StrapiResponse } from '@/lib/strapi';
import { getSession } from '@/app/actions/auth';
import { getAvatarMap } from '@/app/actions/profile';
import { FEED_PAGE_SIZE } from '@/lib/blocks-query';
import { feedItemFromBlock, feedItemFromConnection, isStreamable, itemUsernames, type FeedItem } from '@/lib/feed-item';
import type { Block, Connection } from '@/lib/types';
import type { NameCard } from '@/lib/display-name';

export type StreamTab = 'latest' | 'following' | 'foryou';

export type StreamPage = {
  items: FeedItem[];
  hasMore: boolean;
  page: number;
  /** 本页中我赞过 / 收藏过的 block documentId */
  liked: string[];
  saved: string[];
  /** 本页出现的用户名 → 头像地址（无头像的键不出现） */
  avatars: Record<string, NameCard>;
};

const emptyPage = (page: number): StreamPage => ({
  items: [],
  hasMore: false,
  page,
  liked: [],
  saved: [],
  avatars: {},
});

/** 信息流卡片需要的 Block 字段（三档保持一致，避免某档少字段导致卡片信息缺角） */
function streamBlockFields(qs: URLSearchParams, prefix = 'fields') {
  const fields = [
    'excerpt',
    'coverImageUrl',
    'blockType',
    'creatorName',
    'sourceUrl',
    'connectionCount',
    'commentCount',
    'likeCount',
    'saveCount',
    // isStreamable 靠 stance 剔除客观词条 —— 不取这个字段，过滤就成了空转
    'stance',
    // 显式取 createdAt：一旦传了 fields，Strapi 就不再默认带时间戳，
    // 漏掉它会让卡片上的相对时间静默变成空白
    'createdAt',
  ];
  fields.forEach((f, i) => qs.set(`${prefix}[${i}]`, f));
  return qs;
}

/** 批量取我对这批 block 的点赞/收藏状态；未登录直接返回空 */
async function fetchMyReactions(blockIds: string[]): Promise<{ liked: string[]; saved: string[] }> {
  if (blockIds.length === 0) return { liked: [], saved: [] };
  try {
    const res = await strapiFetch<{ data: { liked: string[]; saved: string[] } }>('/reactions/mine', {
      method: 'POST',
      body: { blockIds },
    });
    return { liked: res.data.liked ?? [], saved: res.data.saved ?? [] };
  } catch {
    return { liked: [], saved: [] };
  }
}

/** 给一批条目补齐伴随数据（互动状态 + 头像），两个请求并发 */
async function decorate(items: FeedItem[], page: number, hasMore: boolean, loggedIn: boolean): Promise<StreamPage> {
  const blockIds = items.map((i) => i.block?.documentId).filter((id): id is string => !!id);
  const names = items.flatMap(itemUsernames);

  const [reactions, avatars] = await Promise.all([
    loggedIn ? fetchMyReactions(blockIds) : Promise.resolve({ liked: [], saved: [] }),
    getAvatarMap(names),
  ]);

  return { items, hasMore, page, liked: reactions.liked, saved: reactions.saved, avatars };
}

/**
 * 「最新」：全站最新 Block；传 section 时只取该板块的。hidden 过滤由后端 block.find 覆盖强制注入。
 */
export async function loadLatestStream(page: number, section?: string): Promise<StreamPage> {
  const session = await getSession();
  const qs = new URLSearchParams({
    'sort[0]': 'createdAt:desc',
    'pagination[page]': String(page),
    'pagination[pageSize]': String(FEED_PAGE_SIZE),
    'populate[tags][fields][0]': 'name',
    'populate[tags][fields][1]': 'slug',
    'populate[tags][fields][2]': 'color',
  });
  if (section) qs.set('filters[section][$eq]', section);
  streamBlockFields(qs);

  try {
    const res = await strapiFetch<StrapiResponse<Block[]>>(`/blocks?${qs}`, { revalidate: 0 });
    const total = res.meta?.pagination?.total ?? 0;
    const blocked = new Set(session?.blockedNames ?? []);
    const items = res.data.map(feedItemFromBlock).filter((i) => isStreamable(i, blocked));
    return decorate(items, page, page * FEED_PAGE_SIZE < total, !!session);
  } catch {
    return emptyPage(page);
  }
}

/** 「关注」：被关注用户的连结 + 连入被关注频道的边，纯时间序。private 由 connection.find 过滤。 */
export async function loadFollowingStream(page: number): Promise<StreamPage> {
  const session = await getSession();
  if (!session) return emptyPage(page);
  const { following, followedChannelIds } = session;
  if (following.length === 0 && followedChannelIds.length === 0) return emptyPage(page);

  const qs = new URLSearchParams({
    'sort[0]': 'createdAt:desc',
    'pagination[page]': String(page),
    'pagination[pageSize]': String(FEED_PAGE_SIZE),
    'fields[0]': 'connectorName',
    'fields[1]': 'createdAt',
    'populate[channel][fields][0]': 'title',
    'populate[channel][fields][1]': 'slug',
    'populate[contentChannel][fields][0]': 'title',
    'populate[contentChannel][fields][1]': 'slug',
    'populate[contentChannel][fields][2]': 'ownerName',
    'populate[contentChannel][fields][3]': 'connectionCount',
  });
  streamBlockFields(qs, 'populate[block][fields]');

  let oi = 0;
  following.forEach((name) => qs.append(`filters[$or][${oi++}][connectorName][$eq]`, name));
  followedChannelIds.forEach((id) => qs.append(`filters[$or][${oi++}][channel][documentId][$eq]`, id));

  try {
    const res = await strapiFetch<StrapiResponse<Connection[]>>(`/connections?${qs}`, { revalidate: 0 });
    const total = res.meta?.pagination?.total ?? 0;
    const blocked = new Set(session.blockedNames);
    const items = res.data.map(feedItemFromConnection).filter((i) => isStreamable(i, blocked));
    return decorate(items, page, page * FEED_PAGE_SIZE < total, true);
  } catch {
    return emptyPage(page);
  }
}

/** 「推荐」：后端按图信号 + 新鲜度 + 互动量排序，前端只负责渲染。 */
export async function loadForYouStream(page: number): Promise<StreamPage> {
  const session = await getSession();
  if (!session) return emptyPage(page);
  try {
    const res = await strapiFetch<StrapiResponse<Connection[]>>(`/feed/for-you?page=${page}`, {
      revalidate: 0,
    });
    const total = res.meta?.pagination?.total ?? 0;
    const blocked = new Set(session.blockedNames);
    const items = res.data.map(feedItemFromConnection).filter((i) => isStreamable(i, blocked));
    return decorate(items, page, page * FEED_PAGE_SIZE < total, true);
  } catch {
    return emptyPage(page);
  }
}

/** 服务端首屏用：按档位取第一页 */
export async function loadStream(tab: StreamTab, page: number): Promise<StreamPage> {
  if (tab === 'following') return loadFollowingStream(page);
  if (tab === 'foryou') return loadForYouStream(page);
  return loadLatestStream(page);
}
