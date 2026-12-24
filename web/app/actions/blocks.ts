'use server';

/**
 * 发布 Block：Editor.js OutputData -> Strapi blocks.content (JSON)
 * 数据原样透传，中间不做任何 HTML 化 —— JSON 进，JSON 存，JSON 出。
 */
import { updateTag } from 'next/cache';
import { strapiFetch, StrapiError, type StrapiResponse } from '@/lib/strapi';
import { getTranslations } from 'next-intl/server';
import type { Block, BlockPerms, BlockRevision, BlockRevisionMeta, EditorJsOutput } from '@/lib/types';

/** 结构化模板属性（如美妆单品）。字段由后端按模板校验。 */
export type TemplatePayload = { key: string; attrs: Record<string, unknown> };

export type CreateBlockResult =
  | { ok: true; block: Block }
  | { ok: false; error: string };

export async function updateBlock(
  documentId: string,
  content: EditorJsOutput,
  coverImageUrl?: string,
  tags?: string[],
  template?: TemplatePayload,
  /** 共管内容：编辑开始时的版本号与修改说明 */
  revision?: { baseRevision: number; summary?: string }
): Promise<{ ok: boolean; error?: string; documentId?: string }> {
  const t = await getTranslations('Errors');
  if (!content?.blocks?.length) {
    return { ok: false, error: t('emptyContent') };
  }
  const hasImage = content.blocks.some((b) => b.type === 'image');
  try {
    await strapiFetch<StrapiResponse<Block>>(`/blocks/${documentId}`, {
      method: 'PUT',
      // coverImageUrl 透传（含空串 = 清空题图）；不传则该字段保持原值
      body: {
        data: {
          content,
          blockType: hasImage ? 'image' : 'text',
          ...(coverImageUrl !== undefined ? { coverImageUrl } : {}),
          // tags 始终透传（含空数组 = 清空），由编辑表单负责当前选择
          ...(tags !== undefined ? { tags } : {}),
          ...(template ? { templateKey: template.key, productAttrs: template.attrs } : {}),
          ...(revision ? { baseRevision: revision.baseRevision, summary: revision.summary || undefined } : {}),
        },
      },
    });
    updateTag('feed');
    updateTag(`block:${documentId}`);
    return { ok: true, documentId };
  } catch (err) {
    if (err instanceof StrapiError) {
      if (err.status === 401) return { ok: false, error: t('loginRequired') };
      if (err.status === 403) return { ok: false, error: t('onlyOwnBlockEdit') };
      if (err.status === 409) return { ok: false, error: t('blockConflict') };
      if (err.status === 400 && template) return { ok: false, error: t('templateInvalid') };
    }
    return { ok: false, error: t('saveFailed') };
  }
}

export async function updateBlockDescription(
  documentId: string,
  description: string
): Promise<{ ok: boolean; error?: string }> {
  const t = await getTranslations('Errors');
  if (description.length > 2000) {
    return { ok: false, error: t('descriptionTooLong') };
  }
  try {
    await strapiFetch(`/blocks/${documentId}/description`, {
      method: 'PUT',
      body: { data: { description } },
    });
    updateTag(`block:${documentId}`);
    return { ok: true };
  } catch (err) {
    if (err instanceof StrapiError) {
      if (err.status === 401) return { ok: false, error: t('loginRequired') };
      if (err.status === 403) return { ok: false, error: t('onlyOwnBlockEdit') };
    }
    return { ok: false, error: t('saveFailed') };
  }
}

export async function deleteBlock(
  documentId: string
): Promise<{ ok: boolean; error?: string }> {
  const t = await getTranslations('Errors');
  try {
    await strapiFetch(`/blocks/${documentId}`, { method: 'DELETE' });
    updateTag('feed');
    updateTag(`block:${documentId}`);
    return { ok: true };
  } catch (err) {
    if (err instanceof StrapiError && err.status === 403) {
      return { ok: false, error: t('onlyOwnBlockDelete') };
    }
    return { ok: false, error: t('deleteFailed') };
  }
}

export async function createBlock(
  content: EditorJsOutput,
  blockType: Block['blockType'] = 'text',
  sourceUrl?: string,
  coverImageUrl?: string,
  tags?: string[],
  template?: TemplatePayload,
  /** 普通心得所属板块；带模板时由后端按模板决定 */
  section?: string
): Promise<CreateBlockResult> {
  const t = await getTranslations('Errors');
  if (!content?.blocks?.length) {
    return { ok: false, error: t('emptyContentCannotPublish') };
  }

  try {
    const res = await strapiFetch<StrapiResponse<Block>>('/blocks', {
      method: 'POST',
      // creator 由后端从 JWT 注入；sourceUrl / coverImageUrl / tags 一并透传
      body: {
        data: {
          content,
          blockType,
          ...(sourceUrl ? { sourceUrl } : {}),
          ...(coverImageUrl ? { coverImageUrl } : {}),
          ...(tags && tags.length ? { tags } : {}),
          ...(template ? { templateKey: template.key, productAttrs: template.attrs } : {}),
          ...(section ? { section } : {}),
        },
      },
    });
    // updateTag（Next 16）：立即过期并等新数据 —— 发布后回到 Feed 必须看到自己的 Block
    updateTag('feed');
    return { ok: true, block: res.data };
  } catch (err) {
    const message =
      err instanceof StrapiError && err.status === 401
        ? t('loginRequiredPublish')
        : err instanceof StrapiError && err.status === 400 && template
          ? t('templateInvalid')
          : t('publishFailed');
    return { ok: false, error: message };
  }
}

export type StanceResult =
  | { ok: true; stance: 'subjective' | 'objective'; locked: boolean }
  | { ok: false; error: string };

/**
 * 切换内容立场（仅管理员，后端二次校验）。
 *
 * objective = 这条内容成为 Wiki 词条的一部分：退出信息流、锁定编辑。
 * subjective = 回到普通社区内容：重回信息流、作者恢复编辑权。
 * locked 由后端 lifecycle 跟随 stance 自动同步，这里不传。
 */
export async function setBlockStance(
  documentId: string,
  stance: 'subjective' | 'objective'
): Promise<StanceResult> {
  const t = await getTranslations('Errors');
  try {
    const res = await strapiFetch<StrapiResponse<{ stance: 'subjective' | 'objective'; locked: boolean }>>(
      `/blocks/${documentId}/stance`,
      { method: 'POST', body: { stance } }
    );
    // 立场变了就换了个"是否进流"的身份，首页与详情页的缓存都得失效
    updateTag('feed');
    updateTag(`block:${documentId}`);
    return { ok: true, stance: res.data.stance, locked: res.data.locked };
  } catch (err) {
    if (err instanceof StrapiError) {
      if (err.status === 401) return { ok: false, error: t('loginRequired') };
      if (err.status === 403) return { ok: false, error: t('wikiAdminOnly') };
    }
    return { ok: false, error: t('actionFailed') };
  }
}

/** 共管内容的版本历史（不含正文） */
export async function getBlockHistory(documentId: string, page = 1) {
  try {
    const res = await strapiFetch<{
      data: BlockRevisionMeta[];
      meta: {
        pagination: { page: number; pageSize: number; total: number };
        block: { documentId: string; excerpt: string; revision: number };
        viewerCan: BlockPerms;
      };
    }>(`/blocks/${encodeURIComponent(documentId)}/revisions?page=${page}`, { revalidate: 0 });
    return { revisions: res.data, ...res.meta };
  } catch {
    return null;
  }
}

/** 某一版快照 + 上一版 */
export async function getBlockRevision(documentId: string, version: number) {
  try {
    const res = await strapiFetch<{
      data: { current: BlockRevision; previous: BlockRevision | null };
      meta: { block: { documentId: string; excerpt: string; revision: number }; viewerCan: BlockPerms };
    }>(`/blocks/${encodeURIComponent(documentId)}/revisions/${version}`, { revalidate: 0 });
    return { ...res.data, ...res.meta };
  } catch {
    return null;
  }
}

/** 回滚：把某一版写回为新的一版 */
export async function revertBlock(
  documentId: string,
  version: number,
  baseRevision: number
): Promise<{ ok: boolean; error?: string }> {
  const t = await getTranslations('Errors');
  try {
    await strapiFetch(`/blocks/${encodeURIComponent(documentId)}/revert`, {
      method: 'POST',
      body: { version, baseRevision },
    });
    updateTag('feed');
    updateTag(`block:${documentId}`);
    return { ok: true };
  } catch (err) {
    if (err instanceof StrapiError) {
      if (err.status === 409) return { ok: false, error: t('blockConflict') };
      if (err.status === 403) return { ok: false, error: t('wikiNoPermission') };
    }
    return { ok: false, error: t('saveFailed') };
  }
}

export type BlockUsages = {
  total: number;
  wiki: { slug: string; title: string }[];
  blocks: { documentId: string; excerpt: string }[];
  channels: { slug: string; title: string }[];
  /** 私密频道、草稿 Wiki 页：只计数不列出 */
  hidden: number;
};

/** 这个 Block 被用在哪里（Wiki 页、其他 Block 的链接或嵌入、频道） */
export async function getBlockUsages(documentId: string): Promise<BlockUsages | null> {
  try {
    const res = await strapiFetch<{ data: BlockUsages }>(`/blocks/${encodeURIComponent(documentId)}/usages`, { revalidate: 0 });
    return res.data;
  } catch {
    return null;
  }
}
