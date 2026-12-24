/**
 * 首页 = 信息流。三档：最新 / 关注 / 推荐（?tab= 驱动，各档可分享可后退）。
 * 首屏在服务端取好第一页，滚动到底由 FeedStream 客户端续页。
 */
import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession } from '@/app/actions/auth';
import { loadStream, type StreamTab } from '@/app/actions/stream';
import { getUnreadCount } from '@/app/actions/notifications';
import { FeedStream } from '@/components/feed-stream';
import { NewChannelForm } from '@/components/new-channel-form';
import { SearchBar } from '@/components/search-bar';
import { StreamTabs } from '@/components/stream-tabs';
import { TrendingTags } from '@/components/trending-tags';

export const dynamic = 'force-dynamic';

/** 未登录时只有「最新」可用；非法值一律落回「最新」 */
function resolveTab(raw: string | string[] | undefined, loggedIn: boolean): StreamTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!loggedIn) return 'latest';
  if (value === 'following' || value === 'foryou') return value;
  return 'latest';
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [{ tab: rawTab }, session] = await Promise.all([searchParams, getSession()]);
  const me = session?.me ?? null;
  const myChannels = session?.channels ?? [];
  const tab = resolveTab(rawTab, !!me);

  const [stream, unread] = await Promise.all([
    loadStream(tab, 1),
    me ? getUnreadCount() : Promise.resolve(0),
  ]);

  const t = await getTranslations('Nav');
  const tc = await getTranslations('Channel');
  const tf = await getTranslations('Feed');

  const followsNothing =
    !!session && session.following.length === 0 && session.followedChannelIds.length === 0;

  return (
    <main className="mx-auto max-w-screen-2xl px-4 py-8 sm:px-6 sm:py-10">
      {/* 区块导航 */}
      <nav className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {me && (
          <Link
            href="/notifications"
            className="link link-hover relative text-base-content/70 hover:text-primary"
          >
            {t('notifications')}
            {unread > 0 && (
              <span className="badge badge-primary badge-xs absolute -right-3 -top-2">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </Link>
        )}
        <Link href="/wiki" className="link link-hover text-base-content/70 hover:text-primary">
          {t('wiki')}
        </Link>
        <Link href="/explore" className="link link-hover text-base-content/70 hover:text-primary">
          {t('explore')}
        </Link>
        <Link href="/search" className="link link-hover text-base-content/70 hover:text-primary">
          {t('search')}
        </Link>
        <Link href="/publish" className="link link-hover text-base-content/70 hover:text-primary">
          {t('publish')}
        </Link>
        {me && (
          <Link href="/settings" className="link link-hover text-base-content/70 hover:text-primary">
            {t('settings')}
          </Link>
        )}
      </nav>

      {/* 搜索 */}
      <div className="mb-8">
        <SearchBar />
      </div>

      {/* 热门话题 */}
      <TrendingTags />

      {/* 我的频道 */}
      {me && (
        <section className="mb-8">
          <h2 className="mb-3 bw-sep">{tc('myChannels')}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {myChannels.map((ch) => (
              <Link
                key={ch.documentId}
                href={`/channel/${ch.slug}`}
                className="badge badge-ghost badge-lg gap-1 border-base-300 hover:border-primary hover:text-primary"
              >
                {ch.title}
              </Link>
            ))}
            <NewChannelForm />
          </div>
        </section>
      )}

      {/* 信息流 */}
      <StreamTabs active={tab} loggedIn={!!me} />

      {tab === 'following' && followsNothing && (
        <p className="mb-4 text-sm bw-muted">
          {tf.rich('noFollow', {
            explore: (chunks) => (
              <Link href="/explore" className="text-base-content underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}

      <FeedStream
        key={tab}
        tab={tab}
        initial={stream}
        myChannels={myChannels}
        canConnect={!!me}
        canReact={!!me}
      />
    </main>
  );
}
