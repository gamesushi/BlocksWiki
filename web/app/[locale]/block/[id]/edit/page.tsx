/**
 * Block 编辑页：载入现有 content 到 Editor.js，保存走 updateBlock。
 * 权限：仅作者本人可进（非作者跳回详情页）；后端 update 也会再校验一次。
 */
import { notFound, redirect } from 'next/navigation';
import { getSession } from '@/app/actions/auth';
import { strapiFetch, type StrapiResponse } from '@/lib/strapi';
import { EditBlockForm } from '@/components/edit-block-form';
import { getTemplates } from '@/app/actions/templates';
import { getBlockUsages } from '@/app/actions/blocks';
import type { Block } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function EditBlockPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let block: Block;
  try {
    block = (
      await strapiFetch<StrapiResponse<Block>>(
        `/blocks/${id}?populate[tags][fields][0]=name&populate[tags][fields][1]=slug&populate[tags][fields][2]=color`,
        { revalidate: 0 }
      )
    ).data;
  } catch {
    notFound();
  }

  const [session, templates, usages] = await Promise.all([getSession(), getTemplates(), getBlockUsages(id)]);
  // 后端算好的权限（作者本人，或锁定单品的管理员/分类维护者）
  const canEdit = block.viewerCan ? block.viewerCan.edit : session?.me.username === block.creatorName;
  if (!session || !canEdit) {
    redirect(`/block/${id}`);
  }

  return (
    <EditBlockForm
      documentId={id}
      initialData={block.content}
      initialDescription={block.description ?? ''}
      initialCoverUrl={block.coverImageUrl ?? ''}
      initialTags={block.tags ?? []}
      templates={templates}
      initialTemplateKey={block.templateKey ?? null}
      initialAttrs={(block.productAttrs as Record<string, unknown> | null) ?? null}
      revision={block.coManaged ? block.revision ?? 1 : undefined}
      canChangeTemplate={!!block.viewerCan?.admin || !block.templateKey}
      usageCount={usages?.total ?? 0}
    />
  );
}
