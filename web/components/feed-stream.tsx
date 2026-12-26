'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { FeedCard } from '@/components/feed-card';
import {
  loadFollowingStream,
  loadForYouStream,
  loadLatestStream,
  type StreamPage,
  type StreamTab,
} from '@/app/actions/stream';
import type { FeedItem } from '@/lib/feed-item';
import type { MyChannel } from '@/components/block-card';
import type { NameCard } from '@/lib/display-name';

const LOADERS: Record<StreamTab, (page: number) => Promise<StreamPage>> = {
  latest: loadLatestStream,
  following: loadFollowingStream,
  foryou: loadForYouStream,
};

/**
 * 信息流滚动容器。
 *
 * 和通用的 PaginatedList 分开的原因：信息流每页除条目外还带两份伴随数据
 * （我的互动状态、头像映射），它们必须跟着新一页一起合并进来，PaginatedList
 * 的 Page<T> 里没有这个通道。这里自己管三份 state 的合并。
 *
 * 触底自动加载（IntersectionObserver）+ 保底的手动按钮：观察器在部分浏览器/
 * 无障碍场景下不触发时，用户仍有明确的加载入口。
 */
export function FeedStream({
  tab,
  initial,
  myChannels,
  canConnect,
  canReact,
  section,
}: {
  /** 只看某个板块（仅对「最新」生效） */
  section?: string;
  tab: StreamTab;
  initial: StreamPage;
  myChannels: MyChannel[];
  canConnect: boolean;
  canReact: boolean;
}) {
  const t = useTranslations('Common');
  const [items, setItems] = useState<FeedItem[]>(initial.items);
  const [page, setPage] = useState(initial.page);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [liked, setLiked] = useState<Set<string>>(new Set(initial.liked));
  const [saved, setSaved] = useState<Set<string>>(new Set(initial.saved));
  const [avatars, setAvatars] = useState<Record<string, NameCard>>(initial.avatars);
  const [isPending, startTransition] = useTransition();
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  // 防止观察器在一次加载未落地前重复触发（isPending 的更新不是同步的）
  const loadingRef = useRef(false);

  // 切换档位时服务端会重新渲染并传入新的 initial —— 重置全部本地状态
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- effect 内同步状态是有意为之（防抖搜索/水合/props 重置），逐个改写有行为风险
    setItems(initial.items);
    setPage(initial.page);
    setHasMore(initial.hasMore);
    setLiked(new Set(initial.liked));
    setSaved(new Set(initial.saved));
    setAvatars(initial.avatars);
  }, [initial]);

  const loadMore = useCallback(() => {
    if (loadingRef.current || !hasMore) return;
    loadingRef.current = true;
    startTransition(async () => {
      try {
        const next = tab === 'latest' && section ? await loadLatestStream(page + 1, section) : await LOADERS[tab](page + 1);
        setItems((prev) => {
          const seen = new Set(prev.map((i) => i.key));
          return [...prev, ...next.items.filter((i) => !seen.has(i.key))];
        });
        setPage(next.page);
        setHasMore(next.hasMore);
        setLiked((prev) => new Set([...prev, ...next.liked]));
        setSaved((prev) => new Set([...prev, ...next.saved]));
        setAvatars((prev) => ({ ...prev, ...next.avatars }));
      } finally {
        loadingRef.current = false;
      }
    });
  }, [tab, page, hasMore, section]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      // 提前一屏开始取下一页，滚动到底时内容已经在了
      { rootMargin: '600px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore, hasMore]);

  if (items.length === 0) {
    return <p className="py-10 text-center text-sm bw-muted">{t('emptyStream')}</p>;
  }

  return (
    <>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 lg:gap-6">
        {items.map((item) => (
          <FeedCard
            key={item.key}
            item={item}
            myChannels={myChannels}
            canConnect={canConnect}
            canReact={canReact}
            liked={!!item.block && liked.has(item.block.documentId)}
            saved={!!item.block && saved.has(item.block.documentId)}
            avatars={avatars}
          />
        ))}
      </ul>

      <div ref={sentinelRef} className="mt-10 flex justify-center">
        {hasMore ? (
          <button
            type="button"
            onClick={loadMore}
            disabled={isPending}
            className="bw-btn-ghost px-4 py-2 text-sm disabled:opacity-40"
          >
            {isPending ? t('loading') : t('loadMore')}
          </button>
        ) : (
          <span className="text-xs bw-muted">{t('endOfStream')}</span>
        )}
      </div>
    </>
  );
}
