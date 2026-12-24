'use server';

/**
 * 分类模板：定义、筛选项计数、按筛选条件浏览。
 * 模板定义的唯一来源在后端（api/src/utils/templates.ts），这里只读取。
 */
import { strapiFetch, type StrapiResponse } from '@/lib/strapi';
import { BLOCK_GRID_FIELDS, blockGridFieldParams, includeAllStances, FEED_PAGE_SIZE } from '@/lib/blocks-query';
import type { Block, TemplateDef, TemplateFacets } from '@/lib/types';

export type BrowseFilters = { category?: string; brand?: string; region?: string };
export type BrowseSort = 'score' | 'new';
export type BrowsePage = { blocks: Block[]; hasMore: boolean; page: number; total: number };

export async function getTemplates(): Promise<TemplateDef[]> {
  try {
    const res = await strapiFetch<{ data: TemplateDef[] }>('/templates', { revalidate: 300 });
    return res.data;
  } catch {
    return [];
  }
}

export async function getTemplate(key: string): Promise<TemplateDef | null> {
  return (await getTemplates()).find((t) => t.key === key) ?? null;
}

export async function getFacets(key: string, f: BrowseFilters): Promise<TemplateFacets | null> {
  const qs = new URLSearchParams();
  if (f.category) qs.set('category', f.category);
  if (f.brand) qs.set('brand', f.brand);
  if (f.region) qs.set('region', f.region);
  try {
    const res = await strapiFetch<{ data: TemplateFacets }>(
      `/templates/${encodeURIComponent(key)}/facets?${qs}`,
      { revalidate: 300 }
    );
    return res.data;
  } catch {
    return null;
  }
}

/**
 * 按模板 + 筛选浏览。分类是前缀匹配：选"基础保养"也包含"基础保养/精华"。
 * 单品是客观词条，必须显式要回（includeAllStances）。
 */
export async function browseTemplate(
  key: string,
  filters: BrowseFilters,
  sort: BrowseSort,
  page: number
): Promise<BrowsePage> {
  const qs = new URLSearchParams({
    'filters[templateKey][$eq]': key,
    'pagination[page]': String(page),
    'pagination[pageSize]': String(FEED_PAGE_SIZE),
  });
  if (filters.category) {
    qs.set('filters[$or][0][facetCategory][$eq]', filters.category);
    // 用范围比较代替 $startsWith（LIKE 走不了索引）。'/' 的下一个字符是 '0'
    qs.set('filters[$or][1][$and][0][facetCategory][$gte]', `${filters.category}/`);
    qs.set('filters[$or][1][$and][1][facetCategory][$lt]', `${filters.category}0`);
  }
  if (filters.brand) qs.set('filters[facetBrand][$eq]', filters.brand);
  if (filters.region) qs.set('filters[facetRegion][$eq]', filters.region);
  if (sort === 'new') {
    qs.set('sort[0]', 'createdAt:desc');
  } else {
    qs.set('sort[0]', 'facetScore:desc');
    qs.set('sort[1]', 'connectionCount:desc');
  }
  blockGridFieldParams(qs);
  // 网格卡片上显示品牌和评分
  // 字段下标必须连续（有空档 Strapi 会拒绝整个请求）
  qs.set(`fields[${BLOCK_GRID_FIELDS.length}]`, 'facetBrand');
  qs.set(`fields[${BLOCK_GRID_FIELDS.length + 1}]`, 'facetScore');
  includeAllStances(qs);
  try {
    const res = await strapiFetch<StrapiResponse<Block[]>>(`/blocks?${qs}`, { revalidate: 60 });
    const total = res.meta?.pagination?.total ?? 0;
    return { blocks: res.data, page, total, hasMore: page * FEED_PAGE_SIZE < total };
  } catch {
    return { blocks: [], page, total: 0, hasMore: false };
  }
}
