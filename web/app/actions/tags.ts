'use server';

/**
 * 标签服务端操作。
 * - listTags：公开可读，供 TagInput 联想建议。
 * - createTag：登录即可创建（全局 folksonomy），重名时幂等返回已存在标签。
 * - getTagContents：按 slug 取标签及其可见的 blocks/channels（私密过滤在服务端完成）。
 */
import { strapiFetch, StrapiError, type StrapiResponse } from '@/lib/strapi';
import { getTranslations } from 'next-intl/server';
import type { Block, Channel, Tag } from '@/lib/types';

export type TagSuggestion = Pick<Tag, 'documentId' | 'name' | 'slug' | 'color'>;

export async function listTags(): Promise<TagSuggestion[]> {
  try {
    const res = await strapiFetch<StrapiResponse<TagSuggestion[]>>(
      '/tags?sort[0]=name:asc&pagination[pageSize]=300&fields[0]=name&fields[1]=slug&fields[2]=color',
      { revalidate: 120 }
    );
    return res.data;
  } catch {
    return [];
  }
}

export type CreateTagResult =
  | { ok: true; tag: TagSuggestion }
  | { ok: false; error: string };

export async function createTag(name: string): Promise<CreateTagResult> {
  const t = await getTranslations('Errors');
  const clean = name.trim();
  if (!clean) return { ok: false, error: t('tagNameEmpty') };

  try {
    const res = await strapiFetch<StrapiResponse<TagSuggestion>>('/tags', {
      method: 'POST',
      body: { data: { name: clean } },
    });
    return { ok: true, tag: res.data };
  } catch (err) {
    // 重名（unique 冲突）→ 取已存在的标签，幂等返回
    if (err instanceof StrapiError && (err.status === 400 || err.status === 409)) {
      try {
        const existing = await strapiFetch<StrapiResponse<TagSuggestion[]>>(
          `/tags?filters[name][$eq]=${encodeURIComponent(clean)}&fields[0]=name&fields[1]=slug&fields[2]=color`
        );
        if (existing.data.length > 0) return { ok: true, tag: existing.data[0] };
      } catch {
        /* fallthrough */
      }
    }
    if (err instanceof StrapiError && err.status === 401) {
      return { ok: false, error: t('loginRequired') };
    }
    return { ok: false, error: t('createFailed') };
  }
}

export type TrendingTag = Pick<Tag, 'documentId' | 'name' | 'slug' | 'color'> & { blockCount: number };

/** 热门话题榜：按挂载的 Block 数倒序 */
export async function getTrendingTags(limit = 20): Promise<TrendingTag[]> {
  try {
    const res = await strapiFetch<StrapiResponse<TrendingTag[]>>(`/tags/trending?limit=${limit}`, {
      revalidate: 300,
    });
    return res.data;
  } catch {
    return [];
  }
}

export type TagContents = {
  tag: {
    name: string;
    slug: string;
    color: string | null;
    description: string | null;
    blockCount: number;
  };
  blocks: Block[];
  channels: Channel[];
};

export type TagContentsPage = TagContents & { hasMore: boolean; page: number };

const TAG_PAGE_SIZE = 24;

/**
 * 路由参数里的 slug 可能已经是百分号编码的（中文标签的 URL 就是这样），
 * 直接再 encodeURIComponent 一次会变成 %25E8%25... 打到后端就查不到。
 * 先尝试解码到原文，再统一编码一次。解码失败（本来就是含 % 的原文）就按原样用。
 */
function normalizeTagSlug(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

export async function getTagContents(slug: string, page = 1): Promise<TagContentsPage | null> {
  try {
    const res = await strapiFetch<StrapiResponse<TagContents>>(
      `/tags/${encodeURIComponent(normalizeTagSlug(slug))}/contents?page=${page}`,
      { revalidate: 120 }
    );
    const total = res.meta?.pagination?.total ?? 0;
    return { ...res.data, page, hasMore: page * TAG_PAGE_SIZE < total };
  } catch {
    return null;
  }
}

/** PaginatedBlocks 的 loadMore 适配：标签流只翻 blocks，频道区块固定在页头 */
export async function loadTagBlocks(
  slug: string,
  page: number
): Promise<{ blocks: Block[]; hasMore: boolean; page: number }> {
  const res = await getTagContents(slug, page);
  if (!res) return { blocks: [], hasMore: false, page };
  return { blocks: res.blocks, hasMore: res.hasMore, page };
}
