/**
 * 首页 = 三个板块的总入口。
 * 未登录：一句话说明 → 美妆 / 美食 / 旅游三张板块卡 → 搜索与热门话题 → 全站最新心得。
 * 已登录：省掉说明，其余相同，另有我的频道和三档信息流（最新 / 关注 / 推荐，?tab= 驱动）。
 * 主导航都在顶栏，这里不再重复一排链接。
 */
import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession } from '@/app/actions/auth';
import { loadStream, type StreamTab } from '@/app/actions/stream';
import { browseTemplate } from '@/app/actions/templates';
import { SECTIONS } from '@/lib/sections';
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

  const [stream, ...tops] = await Promise.all([
    loadStream(tab, 1),
    ...SECTIONS.map((sec) => browseTemplate(sec.template, {}, sec.key === 'beauty' ? 'score' : 'new', 1)),
  ]);
  const boards = SECTIONS.map((sec, i) => ({
    key: sec.key,
    href: sec.href,
    total: tops[i].total,
    images: tops[i].blocks.filter((b) => b.coverImageUrl).slice(0, 3).map((b) => b.coverImageUrl),
  }));

  const th = await getTranslations('Home');
  const ts = await getTranslations('Section');
  const tc = await getTranslations('Channel');
  const tf = await getTranslations('Feed');

  const followsNothing =
    !!session && session.following.length === 0 && session.followedChannelIds.length === 0;

  return (
    <main className="mx-auto max-w-screen-2xl px-4 py-6 sm:px-6 sm:py-8">
      {!me && (
        <section className="mb-6 pt-2">
          <h1 className="bw-heading text-3xl leading-tight text-base-content sm:text-[40px]">{th('portalTitle')}</h1>
          <p className="mt-2 max-w-[36em] text-base-content/65">{th('portalSubtitle')}</p>
        </section>
      )}

      {/* 三个板块入口：各自的配色（data-section）、一句话、数量、几张代表图 */}
      <nav className="mb-10 grid gap-4 md:grid-cols-3" aria-label={th('boards')}>
        {boards.map((bd) => (
          <Link
            key={bd.key}
            href={bd.href}
            data-section={bd.key}
            className="bw-hero bw-plate-0 group flex min-h-48 flex-col justify-between overflow-hidden rounded-2xl p-6 transition-transform duration-200 ease-out hover:-translate-y-0.5"
          >
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="bw-heading text-2xl">{ts(`${bd.key}.name`)}</h2>
                {bd.total > 0 && <span className="bw-on-plate-muted bw-meta text-xs">{ts('count', { count: bd.total })}</span>}
              </div>
              <p className="bw-on-plate-muted mt-1.5 text-sm">{ts(`${bd.key}.tagline`)}</p>
            </div>
            <div className="mt-5 flex h-20 items-end gap-3">
              {bd.images.length > 0 ? (
                bd.images.map((src, i) => (
                  // eslint-disable-next-line @next/next/no-img-element -- 外链图片
                  <img
                    key={i}
                    src={src}
                    alt=""
                    className={bd.key === 'beauty' ? 'bw-product-img h-20 w-16' : 'h-20 w-24 rounded-lg object-cover'}
                  />
                ))
              ) : (
                <span className="bw-on-plate-muted text-sm underline decoration-current/30 underline-offset-4 group-hover:decoration-current">
                  {ts(`${bd.key}.writeCta`)} →
                </span>
              )}
            </div>
          </Link>
        ))}
      </nav>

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
