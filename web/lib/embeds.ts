/**
 * 嵌入块（blockEmbed）的解析：渲染前把正文里引用的 Block 一次批量取回最新内容。
 * 只展开一层：被嵌入的 Block 自己里面若还有嵌入，显示成链接，避免循环和无限展开。
 */
import { strapiFetch, type StrapiResponse } from '@/lib/strapi';
import { includeAllStances } from '@/lib/blocks-query';
import type { Block, EditorJsOutput } from '@/lib/types';

export type EmbedMap = Record<string, Pick<Block, 'documentId' | 'content' | 'excerpt' | 'creatorName'> | null>;

export function collectEmbedIds(...contents: (EditorJsOutput | null | undefined)[]): string[] {
  const ids = new Set<string>();
  for (const c of contents) {
    for (const b of c?.blocks ?? []) {
      const id = (b as { type?: string; data?: { blockId?: unknown } }).type === 'blockEmbed' ? b.data?.blockId : null;
      if (typeof id === 'string' && /^[A-Za-z0-9]+$/.test(id)) ids.add(id);
    }
  }
  return [...ids];
}

/** 取最新内容。取不到的（已删除、已下架）记为 null，渲染成"引用的 Block 已移除" */
export async function fetchEmbeds(ids: string[]): Promise<EmbedMap> {
  const map: EmbedMap = {};
  if (ids.length === 0) return map;
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const qs = new URLSearchParams({ 'pagination[pageSize]': '50' });
    batch.forEach((id, j) => qs.append(`filters[documentId][$in][${j}]`, id));
    ['content', 'excerpt', 'creatorName'].forEach((f, k) => qs.append(`fields[${k}]`, f));
    includeAllStances(qs);
    try {
      const res = await strapiFetch<StrapiResponse<Block[]>>(`/blocks?${qs}`, { revalidate: 0 });
      for (const b of res.data) map[b.documentId] = b;
    } catch {
      // 网络抖动：按"取不到"处理，页面其他部分照常渲染
    }
  }
  for (const id of ids) if (!(id in map)) map[id] = null;
  return map;
}
