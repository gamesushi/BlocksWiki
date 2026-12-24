/**
 * 首页。
 * 未登录：首屏横幅（一句话说清这是什么 + 三件高分单品）→ 美妆分类入口 → 热门话题 → 最新心得。
 * 已登录：省掉横幅，直接是分类入口、我的频道和三档信息流（最新 / 关注 / 推荐，?tab= 驱动）。
 * 主导航都在顶栏，这里不再重复一排链接。
 */
import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession } from '@/app/actions/auth';
import { loadStream, type StreamTab } from '@/app/actions/stream';
import { browseTemplate, getFacets } from '@/app/actions/templates';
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

  const [stream, facets, top] = await Promise.all([
    loadStream(tab, 1),
    getFacets('beauty', {}),
    me ? Promise.resolve(null) : browseTemplate('beauty', {}, 'score', 1),
  ]);

  const th = await getTranslations('Home');
  const tc = await getTranslations('Channel');
  const tf = await getTranslations('Feed');

  const followsNothing =
    !!session && session.following.length === 0 && session.followedChannelIds.length === 0;
  const shelf = (top?.blocks ?? []).filter((b) => b.coverImageUrl).slice(0, 3);

  return (
    <main className="mx-auto max-w-screen-2xl px-4 py-6 sm:px-6 sm:py-8">
      {!me && (
        <section className={`bw-hero mb-8 grid items-center gap-8 overflow-hidden rounded-2xl px-6 py-10 sm:px-10 lg:grid-cols-[1.1fr_1fr] bw-plate-0`}>
          <div>
            <h1 className="bw-heading text-3xl leading-tight text-base-content sm:text-[40px]">
              {th('heroTitleLine1')}
              <br />
              {th('heroTitleLine2')}
            </h1>
            <p className="mt-3 max-w-[30em] text-base-content/70">{th('heroSubtitle', { count: facets?.total ?? 0 })}</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href="/browse/beauty" className="bw-btn">
                {th('browseCta')}
              </Link>
              <Link href="/login?mode=register" className="bw-btn-ghost px-4 py-2 text-sm">
                {th('joinCta')}
              </Link>
            </div>
          </div>
          {shelf.length > 0 && (
            <div className="hidden items-end justify-end gap-6 lg:flex">
              {shelf.map((b) => (
                <Link key={b.documentId} href={`/block/${b.documentId}`} className="block h-40 w-36 transition-transform duration-200 ease-out hover:-translate-y-1">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 外链商品图 */}
                  <img src={b.coverImageUrl} alt={b.excerpt} className="bw-product-img h-full w-full" />
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 美妆分类入口 */}
      {facets && facets.children.length > 0 && (
        <nav className="-mx-1 mb-6 flex gap-2 overflow-x-auto px-1 pb-1" aria-label={th('categories')}>
          <Link href="/browse/beauty" className="bw-badge">
            {th('allBeauty')}
          </Link>
          {facets.children.slice(0, 9).map((c) => (
            <Link key={c.path} href={`/browse/beauty?category=${encodeURIComponent(c.path)}`} className="bw-badge">
              {c.name}
              <span className="bw-count">{c.count.toLocaleString()}</span>
            </Link>
          ))}
        </nav>
      )}

      <div className="mb-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:items-start">
        <SearchBar />
        <TrendingTags limit={10} />
      </div>

      {/* 我的频道 */}
      {me && (
        <section className="mb-8">
          <h2 className="bw-sep mb-3">{tc('myChannels')}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {myChannels.map((ch) => (
              <Link key={ch.documentId} href={`/channel/${ch.slug}`} className="bw-badge">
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
