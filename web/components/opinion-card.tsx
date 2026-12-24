'use client';

import Link from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/avatar';
import { TimeAgo } from '@/components/time-ago';
import { sourceHost } from '@/lib/markdown';
import type { Block } from '@/lib/types';
import { displayNameOf } from '@/lib/display-name';

/**
 * Wiki 页里的一条主观评价。
 *
 * 三个信号必须同时在场，缺一不可 —— 这是产品诚信问题，不是样式偏好：
 *   1. 徽标：明确写着这是「主观评价」，配色与词条正文明显不同；
 *   2. 署名：谁说的、什么时候说的，可点进个人页；
 *   3. 溯源：跳到 Block 详情看完整正文、评论与互动数。
 * 折叠区里的次要条目同样带齐，不因为位置次要就省掉标注。
 */
export function OpinionCard({
  block,
  avatarUrl,
  displayName,
  rank,
}: {
  block: Block;
  avatarUrl?: string | null;
  displayName?: string | null;
  /** 榜首会多一个「最高赞」标记；其余不传 */
  rank?: number;
}) {
  const t = useTranslations('Wiki');
  const tc = useTranslations('Common');
  const host = block.sourceUrl ? sourceHost(block.sourceUrl) : null;

  return (
    <figure className="rounded-xl border border-amber-300/40 bg-amber-50/40 p-4 dark:border-amber-400/25 dark:bg-amber-400/5">
      {/* 标注行 */}
      <figcaption className="mb-2.5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-amber-700 dark:text-amber-300">
          <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
          {t('opinionBadge')}
        </span>
        {rank === 0 && (
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
            {t('topOpinion')}
          </span>
        )}
      </figcaption>

      {/* 署名 */}
      <div className="mb-2 flex items-center gap-2 text-xs text-base-content/55">
        <Avatar username={block.creatorName} avatarUrl={avatarUrl} size={20} />
        <Link href={`/user/${block.creatorName}`} className="font-medium hover:text-primary">
          {displayNameOf(block.creatorName, displayName)}
        </Link>
        <span className="text-base-content/30">·</span>
        <TimeAgo date={block.createdAt} />
      </div>

      {/* 正文摘要 */}
      <p className="whitespace-pre-line text-sm leading-relaxed text-base-content/85">
        {block.excerpt || tc('emptyBlock')}
      </p>

      {/* 互动 + 溯源 */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-base-content/45">
        {(block.likeCount ?? 0) > 0 && <span>♥ {block.likeCount}</span>}
        {(block.saveCount ?? 0) > 0 && <span>⚑ {block.saveCount}</span>}
        {block.commentCount > 0 && (
          <span>
            {block.commentCount} {tc('comments')}
          </span>
        )}
        <Link href={`/block/${block.documentId}`} className="hover:text-primary">
          {t('viewFullOpinion')} →
        </Link>
        {host && (
          <a
            href={block.sourceUrl ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary"
          >
            ↗ {host}
          </a>
        )}
      </div>
    </figure>
  );
}
