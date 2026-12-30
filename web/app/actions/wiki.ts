'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { strapiFetch, StrapiError, type StrapiResponse } from '@/lib/strapi';
import { getTranslations } from 'next-intl/server';
import { includeAllStances } from '@/lib/blocks-query';
import { fetchEmbeds } from '@/lib/embeds';
import type {
  Block,
  Channel,
  EditorJsOutput,
  WikiItem,
  WikiPage,
  WikiPerms,
  WikiRevision,
  WikiRevisionMeta,
  WikiTreeNode,
} from '@/lib/types';

export async function getWikiTree(): Promise<WikiTreeNode[]> {
  try {
    const res = await strapiFetch<{ data: WikiTreeNode[] }>('/wiki-pages/tree', {
      tags: ['wiki'],
      revalidate: 120,
    });
    return res.data;
  } catch {
    return [];
  }
}

export async function getWikiPage(slug: string): Promise<WikiPage | null> {
  try {
    const res = await strapiFetch<StrapiResponse<WikiPage[]>>(
      `/wiki-pages?filters[slug][$eq]=${encodeURIComponent(slug)}&populate[parent][fields][0]=title&populate[parent][fields][1]=slug`,
      { tags: ['wiki', `wiki:${slug}`], revalidate: 120 }
    );
    return res.data[0] ?? null;
  } catch {
    return null;
  }
}

export type ResolvedItem =
  | { type: 'text'; content: EditorJsOutput }
  | { type: 'block'; note?: string; blockId: string; block: Block | null; product?: { volume: string | null }; content?: EditorJsOutput | null; own?: boolean }
  | { type: 'channel'; note?: string; channel: Channel | null }
  | {
      type: 'opinions';
      /** items 数组里的下标 —— 「展开更多」要靠它定位是哪个槽位 */
      slot: number;
      heading?: string;
      /** 首屏直接展开的几条（已按 rankScore 倒序） */
      top: Block[];
      /** 槽位内评价总数（含折叠的） */
      total: number;
      topN: number;
    };

const OPINION_PAGE_SIZE = 10;

/** 取某个评价槽位的一页（首屏之外的「展开更多」走这里） */
export async function loadOpinionPage(
  slug: string,
  slot: number,
  page: number
): Promise<{ blocks: Block[]; hasMore: boolean; page: number }> {
  try {
    const res = await strapiFetch<StrapiResponse<Block[]>>(
      `/wiki-pages/${encodeURIComponent(slug)}/opinions?slot=${slot}&page=${page}`,
      { revalidate: 0 }
    );
    const total = res.meta?.pagination?.total ?? 0;
    return { blocks: res.data, page, hasMore: page * OPINION_PAGE_SIZE < total };
  } catch {
    return { blocks: [], page, hasMore: false };
  }
}

/**
 * 按 documentId 批量查询，自动分批（每批 100，绕过 Strapi pageSize 上限），
 * 避免单页只返回前 100 条导致后续引用被误判为「已移除」。
 */
async function fetchByDocumentIds<T extends { documentId: string }>(
  endpoint: string,
  ids: string[],
  fields: string[],
  /** Wiki 页的正文就是客观词条，必须显式把它们要回来（见 includeAllStances） */
  allStances = false,
): Promise<Map<string, T>> {
  const map = new Map<string, T>();
  if (ids.length === 0) return map;
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const qs = new URLSearchParams({ 'pagination[pageSize]': '100' });
    batch.forEach((id, j) => qs.append(`filters[documentId][$in][${j}]`, id));
    fields.forEach((f, k) => qs.append(`fields[${k}]`, f));
    if (allStances) includeAllStances(qs);
    // Strapi 偶发抖动，重试避免整批被误判为「已移除」
    let ok = false;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      try {
        const res = await strapiFetch<StrapiResponse<T[]>>(`/${endpoint}?${qs}`, { tags: ['wiki'] });
        for (const item of res.data) map.set(item.documentId, item);
        ok = true;
      } catch {
        if (attempt < 2) await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
      }
    }
  }
  return map;
}

/**
 * 批量解析 items 里的 block/channel 引用（分批 $in 查询，零 N+1）。
 * 引用已删除或（private 频道）无权可见 → resolved 为 null，前端渲染占位符。
 *
 * 注意：block 只取轻量字段（excerpt 等），完整 content 交由 /block/[id] 详情页加载。
 * 若把数百个 block 的完整 content 塞进 server-action 返回值，RSC 序列化会丢个别大字段，
 * 表现为「引用的 Block 已被移除」；详情页独立加载则无此问题，页面也更轻。
 */
export async function resolveWikiItems(items: WikiItem[], slug?: string): Promise<ResolvedItem[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 外部（Strapi/Editor.js）数据结构不固定，暂用 any
  const blockIds = items.filter((i) => i.type === 'block').map((i: any) => i.blockId);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 外部（Strapi/Editor.js）数据结构不固定，暂用 any
  const channelIds = items.filter((i) => i.type === 'channel').map((i: any) => i.channelId);

  // 静态引用的两类批量查询 + 每个评价槽位的首屏，一起并发。
  // 槽位挨个 await 会变成 N+1：一页配三四个槽位就是三四次串行往返。
  const opinionSlots = items
    .map((it, slot) => ({ it, slot }))
    .filter(({ it }) => it.type === 'opinions');

  const [blockMap, channelMap, opinionResults] = await Promise.all([
    // Wiki 编排引用的多半正是客观词条，第四个参数不能省
    fetchByDocumentIds<Block>(
      'blocks',
      blockIds,
      ['excerpt', 'coverImageUrl', 'creatorName', 'connectionCount', 'sourceUrl', 'productAttrs'],
      true
    ),
    fetchByDocumentIds<Channel>('channels', channelIds, [
      'title',
      'slug',
      'ownerName',
      'connectionCount',
      'visibility',
    ]),
    Promise.all(
      opinionSlots.map(async ({ it, slot }) => {
        if (!slug) return { slot, blocks: [] as Block[], total: 0 };
        try {
          const res = await strapiFetch<StrapiResponse<Block[]>>(
            `/wiki-pages/${encodeURIComponent(slug)}/opinions?slot=${slot}&page=1`,
            { revalidate: 0 }
          );
          return {
            slot,
            blocks: res.data,
            total: res.meta?.pagination?.total ?? res.data.length,
          };
        } catch {
          return { slot, blocks: [] as Block[], total: 0 };
        }
      })
    ),
  ]);

  const opinionBySlot = new Map(opinionResults.map((r) => [r.slot, r]));
  // 引用的 Block 取完整正文（Wiki 页里显示的是它的最新内容：改那个 Block，这里跟着变）。
  // 只取被引用的那几条，且走独立批量查询，不把大字段塞进上面的轻量列表。
  const embedded = await fetchEmbeds(blockIds.slice(0, 60));
  const contentMap: Record<string, EditorJsOutput | null> = {};
  for (const [id, b] of Object.entries(embedded)) contentMap[id] = b?.content ?? null;

  return items.map((it, slot): ResolvedItem => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 外部（Strapi/Editor.js）数据结构不固定，暂用 any
    if (it.type === 'text') return { type: 'text', content: it.content as any };
    if (it.type === 'block') {
      const record = blockMap.get(it.blockId);
      // 专题直接链接结构化单品来源，避免把整份配方带入结果。
      const block = record ? { ...record, sourceUrl: record.productAttrs?.productUrl || record.sourceUrl } : null;
      if (block) delete block.productAttrs;
      return {
        type: 'block',
        note: it.note,
        blockId: it.blockId,
        block,
        product: record?.productAttrs?.productUrl && record.coverImageUrl
          ? { volume: record.productAttrs.volume ?? null }
          : undefined,
        content: contentMap[it.blockId] ?? null,
        own: !!it.own,
      };
    }
    if (it.type === 'opinions') {
      const got = opinionBySlot.get(slot);
      const topN = Math.min(10, Math.max(1, it.topN ?? 1));
      return {
        type: 'opinions',
        slot,
        heading: it.heading,
        // 首屏只展开 topN 条；接口一页返回 10 条，多出来的留给折叠区直接用，不用再请求
        top: (got?.blocks ?? []).slice(0, topN),
        total: got?.total ?? 0,
        topN,
      };
    }
    return { type: 'channel', note: it.note, channel: channelMap.get(it.channelId) ?? null };
  });
}

export type WikiWriteResult = { ok: true; slug: string } | { ok: false; error: string };

function mapWriteError(err: unknown, t: Awaited<ReturnType<typeof getTranslations>>): WikiWriteResult {
  if (err instanceof StrapiError) {
    if (err.status === 403) return { ok: false, error: t('wikiNoPermission') };
    if (err.status === 409) return { ok: false, error: t('wikiConflict') };
    if (err.status === 400) return { ok: false, error: t('wikiInvalidStructure') };
  }
  return { ok: false, error: t('saveFailed') };
}

export async function createWikiPage(data: {
  title: string;
  intro?: unknown;
  items?: WikiItem[];
  published?: boolean;
  parent?: string | null;
  order?: number;
}): Promise<WikiWriteResult> {
  const t = await getTranslations('Errors');
  try {
    const res = await strapiFetch<StrapiResponse<WikiPage>>('/wiki-pages', {
      method: 'POST',
      body: { data },
    });
    updateTag('wiki');
    revalidatePath('/wiki');
    return { ok: true, slug: res.data.slug };
  } catch (err) {
    return mapWriteError(err, t);
  }
}

export async function updateWikiPage(
  documentId: string,
  slug: string,
  data: {
    title?: string;
    intro?: unknown;
    items?: WikiItem[];
    published?: boolean;
    parent?: string | null;
    order?: number;
    /** 编辑开始时的版本号；与服务端不一致会返回冲突 */
    baseVersion: number;
    summary?: string;
    editPolicy?: 'maintainers' | 'open';
    maintainers?: string[];
    templateKey?: string | null;
    templateCategory?: string | null;
  }
): Promise<WikiWriteResult> {
  const t = await getTranslations('Errors');
  try {
    const res = await strapiFetch<StrapiResponse<WikiPage>>(`/wiki-pages/${documentId}`, {
      method: 'PUT',
      body: { data },
    });
    updateTag('wiki');
    updateTag(`wiki:${slug}`);
    revalidatePath('/wiki');
    return { ok: true, slug: res.data.slug };
  } catch (err) {
    return mapWriteError(err, t);
  }
}

export async function deleteWikiPage(documentId: string): Promise<{ ok: boolean; error?: string }> {
  const t = await getTranslations('Errors');
  try {
    await strapiFetch(`/wiki-pages/${documentId}`, { method: 'DELETE' });
    updateTag('wiki');
    revalidatePath('/wiki');
    return { ok: true };
  } catch (err) {
    const r = mapWriteError(err, t);
    return { ok: false, error: r.ok ? undefined : r.error };
  }
}

export type WikiBacklink = {
  blockDocumentId: string;
  blockExcerpt: string | null;
  creatorName: string | null;
  createdAt: string;
};

/**
 * 某 Wiki 页被哪些 Block 引用（反链）。
 * wiki-ref 行是全反规范化的，这里拿到就能直接渲染，不用再回查 Block。
 */
export async function getWikiBacklinks(
  slug: string,
  page = 1
): Promise<{ items: WikiBacklink[]; total: number }> {
  try {
    const res = await strapiFetch<StrapiResponse<WikiBacklink[]>>(
      `/wiki-pages/${encodeURIComponent(slug)}/backlinks?page=${page}`,
      { revalidate: 60 }
    );
    return { items: res.data, total: res.meta?.pagination?.total ?? res.data.length };
  } catch {
    return { items: [], total: 0 };
  }
}

export type WikiHistory = {
  revisions: WikiRevisionMeta[];
  page: {
    documentId: string;
    slug: string;
    title: string;
    version: number;
    editPolicy: string;
    maintainers: string[];
    templateKey?: string | null;
    templateCategory?: string | null;
  };
  viewerCan: WikiPerms;
  total: number;
  pageNo: number;
  pageSize: number;
};

/** 某页的修改历史（不含正文，按版本倒序） */
export async function getWikiHistory(slug: string, pageNo = 1): Promise<WikiHistory | null> {
  try {
    const res = await strapiFetch<{
      data: WikiRevisionMeta[];
      meta: {
        pagination: { page: number; pageSize: number; total: number };
        page: WikiHistory['page'];
        viewerCan: WikiPerms;
      };
    }>(`/wiki-pages/${encodeURIComponent(slug)}/revisions?page=${pageNo}`, { revalidate: 0 });
    return {
      revisions: res.data,
      page: res.meta.page,
      viewerCan: res.meta.viewerCan,
      total: res.meta.pagination.total,
      pageNo: res.meta.pagination.page,
      pageSize: res.meta.pagination.pageSize,
    };
  } catch {
    return null;
  }
}

/** 某一版快照 + 上一版（对比用） */
export async function getWikiRevision(
  slug: string,
  version: number
): Promise<{
  current: WikiRevision;
  previous: WikiRevision | null;
  page: { documentId: string; slug: string; title: string; version: number };
  viewerCan: WikiPerms;
} | null> {
  try {
    const res = await strapiFetch<{
      data: { current: WikiRevision; previous: WikiRevision | null };
      meta: { page: { documentId: string; slug: string; title: string; version: number }; viewerCan: WikiPerms };
    }>(`/wiki-pages/${encodeURIComponent(slug)}/revisions/${version}`, { revalidate: 0 });
    return { ...res.data, page: res.meta.page, viewerCan: res.meta.viewerCan };
  } catch {
    return null;
  }
}

/** 回滚：把某版快照写回为一个新版本 */
export async function revertWikiPage(slug: string, version: number, baseVersion: number): Promise<WikiWriteResult> {
  const t = await getTranslations('Errors');
  try {
    await strapiFetch(`/wiki-pages/${encodeURIComponent(slug)}/revert`, {
      method: 'POST',
      body: { version, baseVersion },
    });
    updateTag('wiki');
    updateTag(`wiki:${slug}`);
    revalidatePath('/wiki');
    return { ok: true, slug };
  } catch (err) {
    return mapWriteError(err, t);
  }
}
