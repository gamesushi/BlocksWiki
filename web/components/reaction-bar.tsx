'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { toggleReaction } from '@/app/actions/reactions';

/**
 * 点赞 / 收藏。乐观切换：点击立刻改本地状态与计数，服务端返回的权威计数再覆盖一次；
 * 失败则回滚到点击前的快照并提示（不做静默失败 —— 用户以为赞上了其实没有是最糟的）。
 *
 * 未登录时不隐藏按钮，而是渲染成禁用态：藏起来会让访客以为这个站没有互动功能。
 */
export function ReactionBar({
  blockId,
  initialLikeCount,
  initialSaveCount,
  initialLiked,
  initialSaved,
  canReact,
  size = 'sm',
}: {
  blockId: string;
  initialLikeCount: number;
  initialSaveCount: number;
  initialLiked: boolean;
  initialSaved: boolean;
  canReact: boolean;
  size?: 'sm' | 'md';
}) {
  const t = useTranslations('Reactions');
  const [liked, setLiked] = useState(initialLiked);
  const [saved, setSaved] = useState(initialSaved);
  const [likeCount, setLikeCount] = useState(initialLikeCount);
  const [saveCount, setSaveCount] = useState(initialSaveCount);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const run = (kind: 'like' | 'save') => {
    if (!canReact) return;
    const snapshot = { liked, saved, likeCount, saveCount };
    // 乐观：先动 UI
    if (kind === 'like') {
      setLiked(!liked);
      setLikeCount((c) => Math.max(0, c + (liked ? -1 : 1)));
    } else {
      setSaved(!saved);
      setSaveCount((c) => Math.max(0, c + (saved ? -1 : 1)));
    }
    setError(null);

    startTransition(async () => {
      const res = await toggleReaction(blockId, kind);
      if (!res.ok) {
        setLiked(snapshot.liked);
        setSaved(snapshot.saved);
        setLikeCount(snapshot.likeCount);
        setSaveCount(snapshot.saveCount);
        setError(res.error);
        return;
      }
      // 服务端计数是权威值（可能有并发互动），落地覆盖乐观值
      setLikeCount(res.likeCount);
      setSaveCount(res.saveCount);
      if (kind === 'like') setLiked(res.active);
      else setSaved(res.active);
    });
  };

  const text = size === 'md' ? 'text-sm' : 'text-[11px]';
  const icon = size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const btn = (active: boolean, activeClass: string) =>
    `inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 transition-colors ${text} ${
      canReact ? 'hover:bg-base-200' : 'cursor-default'
    } ${active ? activeClass : 'text-base-content/45'}`;

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => run('like')}
        disabled={!canReact}
        aria-pressed={liked}
        title={canReact ? t('like') : t('loginToReact')}
        className={btn(liked, 'text-rose-500')}
      >
        <svg viewBox="0 0 24 24" className={icon} fill={liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
          <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1L12 21l7.7-7.6 1.1-1a5.5 5.5 0 0 0 0-7.8z" />
        </svg>
        {likeCount > 0 && <span className="tabular-nums">{likeCount}</span>}
      </button>

      <button
        type="button"
        onClick={() => run('save')}
        disabled={!canReact}
        aria-pressed={saved}
        title={canReact ? t('save') : t('loginToReact')}
        className={btn(saved, 'text-amber-500')}
      >
        <svg viewBox="0 0 24 24" className={icon} fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
        {saveCount > 0 && <span className="tabular-nums">{saveCount}</span>}
      </button>

      {error && <span className="text-[10px] text-error">{error}</span>}
    </span>
  );
}
