import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { getWikiTree } from '@/app/actions/wiki';
import { getSession } from '@/app/actions/auth';
import { loadStream, type StreamTab } from '@/app/actions/stream';
import { browseTemplate, getFacets } from '@/app/actions/templates';
import { BlockCard } from '@/components/block-card';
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

  const [stream, products, facets, wiki] = await Promise.all([
    loadStream(tab, 1),
    browseTemplate('beauty', {}, 'new', 1),
    getFacets('beauty', {}),
    getWikiTree(),
  ]);
  const t = await getTranslations('Section.beauty');
  const ts = await getTranslations('Section');
  const regionLabel = await getTranslations('Template.beauty.options.region');
  const regions = facets?.regions ?? [];
  const jpkr = regions.length === 2 && regions.every(r => ['日系', '韩系'].includes(r.name))
    && regions.reduce((sum, r) => sum + r.count, 0) === products.total;
  const topics = wiki.filter(page => page.published).slice(0, 10);
  const tw = await getTranslations('Wiki');
  const tc = await getTranslations('Channel');
  const tf = await getTranslations('Feed');

  const followsNothing =
    !!session && session.following.length === 0 && session.followedChannelIds.length === 0;

  return (
    <main className="mx-auto max-w-screen-2xl px-4 py-6 sm:px-6 sm:py-8">
      <section className="bw-hero bw-plate-0 mb-6 grid items-center gap-6 rounded-2xl p-6 sm:p-10 lg:grid-cols-2">
        <div>
          <h1 className="bw-heading text-3xl leading-tight sm:text-[40px]">{t(jpkr ? 'jpkrHeadline' : 'headline')}</h1>
          <p className="bw-on-plate-muted mt-3 max-w-md">{t(jpkr ? 'jpkrSubtitle' : 'subtitle', { count: products.total })}</p>
          {jpkr && (
            <div className="mt-4 flex flex-wrap gap-3">
              {regions.map(({ name, count }) => (
                <Link key={name} href={`/browse/beauty?region=${encodeURIComponent(name)}`}
                  className="bw-badge hover:underline">
                  {regionLabel(name)} · {count} →
                </Link>
              ))}
            </div>
          )}
        </div>
        <div>
          <div className="text-base-content"><SearchBar /></div>
          <nav className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label={ts('categories')}>
            <Link className="font-semibold hover:underline" href="/browse/beauty">{t('browseCta')} →</Link>
            {facets?.children.slice(0, 10).map(c => (
              <Link key={c.path} href={`/browse/beauty?category=${encodeURIComponent(c.path)}`} className="hover:underline">
                {c.name}
              </Link>
            ))}
          </nav>
        </div>
      </section>

      {tab === 'latest' && (
        <section className="mb-10">
          <div className="mb-4 flex flex-wrap items-baseline gap-4">
            <h2 className="bw-heading text-xl">{t('featured')}</h2>
            <Link className="text-sm text-base-content/65 hover:underline" href="/browse/beauty">
              {ts('seeAll', { count: products.total })} →
            </Link>
            <Link className="bw-badge ml-auto" href={me ? '/publish?template=beauty' : '/login?mode=register'}>
              + {t('writeCta')}
            </Link>
          </div>
          {products.total ? (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {products.blocks.slice(0, 6).map(block => (
                <BlockCard key={block.documentId} block={block} myChannels={myChannels} showConnect={!!me} />
              ))}
            </ul>
          ) : <p className="bw-muted">{t('emptyFeatured')}</p>}
        </section>
      )}

      {tab === 'latest' && topics.length > 0 && (
        <section className="mb-10">
          <h2 className="bw-heading mb-4 text-xl"><Link href="/wiki">{tw('homeTitle')} →</Link></h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {topics.map(page => (
              <Link key={page.documentId} href={`/wiki/${page.slug}`}
                className="bw-card bw-card-hover flex min-w-0 items-center justify-between gap-2 !px-5 !py-4">
                <span className="bw-title truncate">{page.title}</span><span aria-hidden="true">↗</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <TrendingTags limit={10} />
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

      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="bw-heading text-xl">{t('notes')}</h2>
        <Link href={me ? '/publish' : '/login?mode=register'} className="text-sm hover:underline">{t('writeNoteCta')} →</Link>
      </div>
      {me && <StreamTabs active={tab} loggedIn />}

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

      {stream.items.length === 0 && tab === 'latest' ? (
        <p className="bw-muted">{t('emptyNotes')}</p>
      ) : (
        <FeedStream key={tab} tab={tab} initial={stream} myChannels={myChannels} canConnect={!!me} canReact={!!me} />
      )}
    </main>
  );
}
