'use server';

/**
 * 点赞 / 收藏。计数与 reaction 行的一致性完全在后端 toggle 里维护，
 * 这里只负责透传与错误归一化 —— 前端拿到最新计数后直接落地乐观 UI。
 */
import { strapiFetch, StrapiError, type StrapiResponse } from '@/lib/strapi';
import { getTranslations } from 'next-intl/server';
import { FEED_PAGE_SIZE } from '@/lib/blocks-query';
import type { Block } from '@/lib/types';

export type ReactionKind = 'like' | 'save';

export type ToggleResult =
  | { ok: true; active: boolean; likeCount: number; saveCount: number }
  | { ok: false; error: string };

export async function toggleReaction(blockId: string, kind: ReactionKind): Promise<ToggleResult> {
  const t = await getTranslations('Errors');
  try {
    const res = await strapiFetch<
      StrapiResponse<{ active: boolean; likeCount: number; saveCount: number }>
    >('/reactions/toggle', { method: 'POST', body: { blockId, kind } });
    return {
      ok: true,
      active: res.data.active,
      likeCount: res.data.likeCount,
      saveCount: res.data.saveCount,
    };
  } catch (err) {
    if (err instanceof StrapiError && err.status === 401) return { ok: false, error: t('loginRequired') };
    return { ok: false, error: t('actionFailed') };
  }
}

/** 我对单个 Block 的互动状态（详情页用；未登录返回全 false） */
export async function getMyReactionState(blockId: string): Promise<{ liked: boolean; saved: boolean }> {
  try {
    const res = await strapiFetch<StrapiResponse<{ liked: string[]; saved: string[] }>>(
      '/reactions/mine',
      { method: 'POST', body: { blockIds: [blockId] } }
    );
    return {
      liked: (res.data.liked ?? []).includes(blockId),
      saved: (res.data.saved ?? []).includes(blockId),
    };
  } catch {
    return { liked: false, saved: false };
  }
}

export type MyReactionPage = { blocks: Block[]; hasMore: boolean; page: number };

/** 「我赞过 / 我收藏的」列表，按我互动的时间倒序 */
export async function getMyReactedBlocks(kind: ReactionKind, page: number): Promise<MyReactionPage> {
  try {
    const res = await strapiFetch<StrapiResponse<Block[]>>(
      `/reactions/my-list?kind=${kind}&page=${page}`,
      { revalidate: 0 }
    );
    const total = res.meta?.pagination?.total ?? 0;
    return { blocks: res.data, page, hasMore: page * FEED_PAGE_SIZE < total };
  } catch {
    return { blocks: [], hasMore: false, page };
  }
}

/** PaginatedBlocks 的 loadMore 适配 */
export async function loadMyLikedPage(page: number): Promise<MyReactionPage> {
  return getMyReactedBlocks('like', page);
}

export async function loadMySavedPage(page: number): Promise<MyReactionPage> {
  return getMyReactedBlocks('save', page);
}
