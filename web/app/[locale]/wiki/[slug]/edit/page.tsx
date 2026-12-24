import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession } from '@/app/actions/auth';
import { getWikiTree, getWikiPage, resolveWikiItems } from '@/app/actions/wiki';
import { WikiEditor, type EditorItem } from '@/components/wiki-editor';
import { contentToText } from '@/lib/editorjs-text';
import type { WikiItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function EditWikiPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTranslations('Wiki');
  const [session, page, nodes] = await Promise.all([getSession(), getWikiPage(slug), getWikiTree()]);
  if (!session?.me.isAdmin) redirect('/wiki');
  if (!page) notFound();

  // 把持久化的 items 还原为编辑器友好形态（带展示 label）。
  // 评价槽位不走 resolved —— resolved 是「渲染用」形态（topN 条内容 + 总数），
  // 编辑器要的是原始的查询描述（从哪取、取多少），只有 page.items 里有。
  const rawItems = page.items ?? [];
  const resolved = await resolveWikiItems(rawItems);
  const editorItems: EditorItem[] = resolved.map((it, i) => {
    if (it.type === 'text') return { type: 'text', text: contentToText(it.content) };
    if (it.type === 'block')
      return {
        type: 'block',
        blockId: it.block?.documentId ?? '',
        label: it.block?.excerpt || t('removedBlock'),
        note: it.note ?? '',
      };
    if (it.type === 'opinions') {
      const raw = rawItems[i] as Extract<WikiItem, { type: 'opinions' }>;
      const isTag = raw?.source?.kind === 'tag';
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 外部（Strapi/Editor.js）数据结构不固定，暂用 any
      const value = isTag ? (raw.source as any).slug : (raw?.source as any)?.channelId ?? '';
      return {
        type: 'opinions',
        heading: raw?.heading ?? '',
        sourceKind: isTag ? 'tag' : 'channel',
        sourceValue: value,
        label: value,
        topN: raw?.topN ?? 1,
        max: raw?.max ?? 20,
      };
    }
    return {
      type: 'channel',
      channelId: it.channel?.documentId ?? '',
      label: it.channel?.title || t('removedChannel'),
      note: it.note ?? '',
    };
  });

  return (
    <WikiEditor
      mode="edit"
      documentId={page.documentId}
      slug={page.slug}
      nodes={nodes}
      initial={{
        title: page.title,
        introText: contentToText(page.intro),
        published: page.published,
        parent: page.parent?.documentId ?? null,
        order: page.order,
        items: editorItems,
      }}
    />
  );
}
