'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { OpinionCard } from '@/components/opinion-card';
import { loadOpinionPage } from '@/app/actions/wiki';
import type { Block } from '@/lib/types';
import type { NameCard } from '@/lib/display-name';

/**
 * 一个评价槽位的展开/折叠壳。
 *
 * 刻意做成一个「小」客户端组件而不是把整个 WikiContent 改成 client：
 * WikiContent 一次要渲染数百个 block，整体改成客户端组件会让这些对象
 * 全部过 RSC 序列化边界，个别大对象会丢字段、表现成「已移除」占位（踩过）。
 * 折叠状态只是这一小块的 UI 状态，隔离在这里最省。
 */
export function OpinionSlot({
  slug,
  slot,
  heading,
  top,
  total,
  avatars,
}: {
  slug: string;
  slot: number;
  heading?: string;
  top: Block[];
  total: number;
  avatars: Record<string, NameCard>;
}) {
  const t = useTranslations('Wiki');
  const tc = useTranslations('Common');
  const [extra, setExtra] = useState<Block[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [isPending, startTransition] = useTransition();

  const shown = top.length + extra.length;
  const remaining = Math.max(0, total - shown);

  const expand = () => {
    setExpanded(true);
    if (extra.length > 0 || !hasMore) return;
    startTransition(async () => {
      const res = await loadOpinionPage(slug, slot, 1);
      // 首屏已经展开了前 topN 条，这一页里重复的部分要去掉
      const seen = new Set(top.map((b) => b.documentId));
      setExtra(res.blocks.filter((b) => !seen.has(b.documentId)));
      setPage(1);
      setHasMore(res.hasMore);
    });
  };

  const loadMore = () => {
    startTransition(async () => {
      const res = await loadOpinionPage(slug, slot, page + 1);
      const seen = new Set([...top, ...extra].map((b) => b.documentId));
      setExtra((prev) => [...prev, ...res.blocks.filter((b) => !seen.has(b.documentId))]);
      setPage(res.page);
      setHasMore(res.hasMore);
    });
  };

  if (total === 0) return null;

  return (
    <section>
      <div className="mb-3 flex items-baseline gap-3">
        <h2 className="bw-sep">{heading || t('opinionsHeading')}</h2>
        <span className="text-xs text-base-content/40 tabular-nums">{total}</span>
      </div>

      <div className="space-y-3">
        {top.map((block, i) => (
          <OpinionCard
            key={block.documentId}
            block={block}
            avatarUrl={avatars[block.creatorName]?.avatarUrl}
            displayName={avatars[block.creatorName]?.displayName}
            rank={i}
          />
        ))}

        {expanded &&
          extra.map((block) => (
            <OpinionCard
              key={block.documentId}
              block={block}
              avatarUrl={avatars[block.creatorName]?.avatarUrl}
              displayName={avatars[block.creatorName]?.displayName}
            />
          ))}
      </div>

      {!expanded && remaining > 0 && (
        <button
          type="button"
          onClick={expand}
          disabled={isPending}
          className="mt-3 text-xs text-base-content/55 transition-colors hover:text-primary disabled:opacity-40"
        >
          {isPending ? tc('loading') : t('moreOpinions', { count: remaining })} ▾
        </button>
      )}

      {expanded && hasMore && (
        <button
          type="button"
          onClick={loadMore}
          disabled={isPending}
          className="mt-3 text-xs text-base-content/55 transition-colors hover:text-primary disabled:opacity-40"
        >
          {isPending ? tc('loading') : tc('loadMore')}
        </button>
      )}

      {expanded && !hasMore && shown > top.length && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="mt-3 text-xs text-base-content/45 transition-colors hover:text-base-content"
        >
          {t('collapseOpinions')} ▴
        </button>
      )}
    </section>
  );
}
