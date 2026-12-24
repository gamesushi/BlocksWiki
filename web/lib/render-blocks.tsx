/**
 * Editor.js JSON -> React 渲染器（服务端组件可用，零客户端 JS）。
 * Editor.js 的 text 字段是受控的内联 HTML（b/i/a/mark）；
 * 放行 Link 工具后用户可注入任意 <a>，故用 isomorphic-dompurify 净化后再注入，
 * 防 XSS（如 javascript: 伪协议）。仅白名单内标签/属性通过。
 */
import DOMPurify from 'isomorphic-dompurify';
import type { EditorJsBlockNode, EditorJsOutput } from './types';
import Link from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import type { EmbedMap } from './embeds';

const ALLOWED_TAGS = [
  'p', 'br', 'h1', 'h2', 'h3', 'h4',
  'ul', 'ol', 'li', 'blockquote',
  'b', 'i', 'em', 'strong', 'mark', 'a', 'span',
];
const ALLOWED_ATTR = ['href', 'target', 'rel', 'class', 'title'];

function Inline({ html }: { html: string }) {
  const clean = DOMPurify.sanitize(html ?? '', {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
  });
  return <span dangerouslySetInnerHTML={{ __html: clean }} />;
}

function renderNode(node: EditorJsBlockNode, i: number, embeds?: EmbedMap) {
  switch (node.type) {
    case 'header': {
      const lvl = Math.min(Math.max(Number(node.data.level) || 2, 1), 4) as 1 | 2 | 3 | 4;
      const Tag = `h${lvl}` as const;
      const sizeCls = {
        1: 'text-2xl font-semibold',
        2: 'text-xl font-semibold',
        3: 'text-lg font-medium',
        4: 'text-base font-medium',
      }[lvl];
      return (
        <Tag key={i} className={`${sizeCls} tracking-tight`}>
          <Inline html={String(node.data.text ?? '')} />
        </Tag>
      );
    }
    case 'paragraph':
      return (
        <p key={i} className="leading-relaxed text-base-content/85">
          <Inline html={String(node.data.text ?? '')} />
        </p>
      );
    case 'list': {
      const Tag = node.data.style === 'ordered' ? 'ol' : 'ul';
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 列表项可能是 string 或 {content}
      const items: any[] = node.data.items ?? [];
      return (
        <Tag key={i} className="list-inside list-disc space-y-1 text-base-content/85">
          {items.map((item, j) => (
            <li key={j}>
              <Inline html={typeof item === 'string' ? item : String(item?.content ?? '')} />
            </li>
          ))}
        </Tag>
      );
    }
    case 'quote':
      return (
        <blockquote key={i} className="border-l-2 border-neutral-300 pl-3 text-neutral-500">
          <Inline html={String(node.data.text ?? '')} />
        </blockquote>
      );
    case 'image': {
      const url = node.data?.file?.url ?? node.data?.url;
      if (!url) return null;
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={url} alt={String(node.data.caption ?? '')} className="w-full rounded" />
      );
    }
    case 'blockEmbed':
      return <EmbedFigure key={i} blockId={String(node.data.blockId ?? '')} embeds={embeds} />;
    default:
      return null; // 未知块类型静默跳过，保证前向兼容
  }
}

/**
 * 嵌入块：显示被引用 Block 的最新内容（只展开一层；里面再有嵌入就显示为链接）。
 * 没有传 embeds（调用方没预取）或取不到时，退化为一个链接或"已移除"提示。
 */
function EmbedFigure({ blockId, embeds }: { blockId: string; embeds?: EmbedMap }) {
  const t = useTranslations('Block');
  const target = embeds?.[blockId];
  if (embeds && target === null) {
    return <p className="rounded-lg border border-dashed border-base-300 px-4 py-3 text-xs text-base-content/50">{t('embedRemoved')}</p>;
  }
  if (!target) {
    return (
      <Link href={`/block/${blockId}`} className="block rounded-lg border border-base-300 px-4 py-3 text-sm text-primary hover:underline">
        {t('embedOpen')} →
      </Link>
    );
  }
  return (
    <figure className="bw-embed rounded-r-lg border-l-2 border-primary/50 bg-base-100 py-3 pl-4 pr-3">
      <div className="space-y-2 text-[15px]">
        {target.content?.blocks?.map((n, j) => renderNode(n, j))}
      </div>
      <figcaption className="mt-2 flex items-center gap-2 text-[11px] text-base-content/45">
        <span>{t('embedFrom', { name: target.creatorName ?? '' })}</span>
        <span aria-hidden="true">·</span>
        <Link href={`/block/${blockId}`} className="hover:text-base-content">
          {t('embedOpen')} →
        </Link>
      </figcaption>
    </figure>
  );
}

/** embeds：正文里嵌入块的最新内容（用 lib/embeds 的 fetchEmbeds 预取）。不传则嵌入块显示成链接 */
export function RenderBlocks({ content, embeds }: { content: EditorJsOutput; embeds?: EmbedMap }) {
  return <div className="space-y-3">{content.blocks.map((n, i) => renderNode(n, i, embeds))}</div>;
}
