import type { Block, Channel, Connection } from './types';

/**
 * 信息流的统一条目模型。
 *
 * 三档流的数据来源不同 —— 「最新」是 Block[]，「关注」「推荐」是 Connection[]
 * （活动单元是"X 把内容连进频道"这条边）。归一化成同一个模型后，三档共用一张
 * FeedCard，卡片只关心"内容是什么 + 谁的动作 + 连进了哪"，不关心它来自哪个接口。
 */
export type FeedItem = {
  /** 去重与 React key：同一 block 在不同边上出现时按边区分 */
  key: string;
  /** 内容是 Block */
  block: Block | null;
  /** 内容是频道块（频道→频道边） */
  channel: Channel | null;
  /** 做出连结动作的人；「最新」流没有动作者，为 null */
  actorName: string | null;
  /** 内容被连进的频道 */
  targetChannel: Channel | null;
  /** 展示用时间（最新流=Block 创建时间，其余=连结时间） */
  at: string;
};

/** 「最新」流：Block 直接成为条目，没有连结上下文 */
export function feedItemFromBlock(block: Block): FeedItem {
  return {
    key: `b:${block.documentId}`,
    block,
    channel: null,
    actorName: null,
    targetChannel: null,
    at: block.createdAt,
  };
}

/**
 * 「关注」「推荐」流：一条 Connection 成为一个条目。
 * 内容两侧都空的边（block 与 contentChannel 皆无）是数据残留，调用方应过滤掉。
 */
export function feedItemFromConnection(conn: Connection): FeedItem {
  return {
    key: `c:${conn.documentId}`,
    block: conn.block ?? null,
    channel: conn.contentChannel ?? null,
    actorName: conn.connectorName ?? null,
    targetChannel: conn.channel ?? null,
    at: conn.createdAt,
  };
}

/**
 * 条目能不能进信息流。两条规则合成一个判断，三档流共用 ——
 * 分散到各档去写，漏一处客观词条就漏进流里了。
 *
 * 1. 得有可渲染的内容（两侧都空的边是数据残留）。
 * 2. 客观词条（stance=objective）不进信息流。它由 Wiki 维护，只能通过
 *    Wiki 页、频道、搜索和直接链接抵达。
 * 3. 我屏蔽的人的内容不进我的流。
 *
 * 「最新」档在 API 层就被 block.find 的默认过滤挡掉了，这里是「关注」「推荐」
 * 两档的落地点（它们查的是 connections / for-you，不经过 block.find）。
 */
export function isStreamable(item: FeedItem, blockedNames?: Set<string>): boolean {
  if (!item.block && !item.channel) return false;
  if (item.block?.stance === 'objective') return false;
  // 3. 屏蔽的人不该出现在我的流里 —— 作者和动作者两个身份都要看，
  //    否则被屏蔽的人只要去连结点什么，照样能出现在我眼前
  if (blockedNames?.size) {
    if (item.actorName && blockedNames.has(item.actorName)) return false;
    if (item.block?.creatorName && blockedNames.has(item.block.creatorName)) return false;
    if (item.channel?.ownerName && blockedNames.has(item.channel.ownerName)) return false;
  }
  return true;
}

/** 条目里所有需要头像的用户名（内容作者 + 动作者） */
export function itemUsernames(item: FeedItem): string[] {
  return [item.actorName, item.block?.creatorName, item.channel?.ownerName].filter(
    (n): n is string => !!n
  );
}
