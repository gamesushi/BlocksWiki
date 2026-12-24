/**
 * 话题页：某标签下的 Block 信息流（分页滚动）+ 该标签的 Channels（页头固定区块）。
 * 私密频道过滤已在服务端完成。
 */
import type { Metadata } from 'next';
import Link, { getPathname } from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { getSession } from '@/app/actions/auth';
import { getTagContents, loadTagBlocks } from '@/app/actions/tags';
import { PaginatedBlocks } from '@/components/paginated-blocks';
import type { Channel } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const languages: Record<string, string> = {};
  for (const loc of routing.locales) {
    languages[loc] = getPathname({ href: `/tag/${slug}`, locale: loc });
  }
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
    alternates: { languages },
  };
}

export default async function TagPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTranslations('Tag');
  const tc = await getTranslations('Common');

  const [data, session] = await Promise.all([getTagContents(slug, 1), getSession()]);
  if (!data) notFound();

  const { tag, blocks, channels } = data;
  const me = session?.me ?? null;
  const myChannels = session?.channels ?? [];

  return (
    <main className="px-6 py-10">
      <header className="mb-10">
        <nav className="mb-3 flex gap-4 text-sm bw-muted">
          <Link href="/" className="hover:text-base-content/70">
            {tc('backHome')}
          </Link>
          <Link href="/explore" className="hover:text-base-content/70">
            {t('backToExplore')}
          </Link>
        </nav>
        <div className="flex items-center gap-3">
          {tag.color && (
            <span className="h-4 w-4 rounded-full" style={{ backgroundColor: tag.color }} />
          )}
          <h1 className="text-2xl font-medium tracking-tight">#{tag.name}</h1>
          <span className="text-sm bw-muted tabular-nums">{tag.blockCount}</span>
        </div>
        {tag.description && (
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-base-content/60">
            {tag.description}
          </p>
        )}
      </header>

      {channels.length > 0 && (
        <section className="mb-12">
          <h2 className="mb-4 bw-sep">{t('channelsWithTag')}</h2>
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {channels.map((ch: Channel) => (
              <li key={ch.documentId}>
                <Link href={`/channel/${ch.slug}`} className="bw-card bw-card-hover block p-5">
                  <h3 className="truncate text-sm font-medium text-base-content">{ch.title}</h3>
                  <p className="mt-1 text-xs text-base-content/50">
                    {ch.ownerName} · {ch.connectionCount} blocks
                  </p>
                  {ch.description && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-base-content/60">
                      {ch.description}
                    </p>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {blocks.length > 0 ? (
        <section>
          <h2 className="mb-4 bw-sep">{t('blocksWithTag')}</h2>
          <PaginatedBlocks
            initialBlocks={blocks}
            initialHasMore={data.hasMore}
            myChannels={myChannels}
            showConnect={!!me}
            loadMore={loadTagBlocks.bind(null, slug)}
            gridClassName="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 lg:gap-6"
          />
        </section>
      ) : (
        channels.length === 0 && <p className="text-sm bw-muted">{t('empty')}</p>
      )}
    </main>
  );
}
