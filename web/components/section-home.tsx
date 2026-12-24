/**
 * 板块入口页（/beauty、/food、/travel 共用）。
 * 横幅 → 分类入口 → 精选（结构化内容）→ 大家的心得（本板块信息流）。
 * 板块配色由 <main data-section> 决定（globals.css 里的板块令牌）。
 * 内容还少的板块：分类用模板的建议分类，精选和心得给出"写第一篇"的入口。
 */
import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession } from '@/app/actions/auth';
import { loadLatestStream } from '@/app/actions/stream';
import { browseTemplate, getFacets, getTemplate } from '@/app/actions/templates';
import { FeedStream } from '@/components/feed-stream';
import { BlockCard } from '@/components/block-card';
import { sectionOf, type SectionKey } from '@/lib/sections';

export async function SectionHome({ section }: { section: SectionKey }) {
  const sec = sectionOf(section)!;
  const t = await getTranslations(`Section.${section}`);
  const ts = await getTranslations('Section');
  const [session, tpl, facets, featured, notes] = await Promise.all([
    getSession(),
    getTemplate(sec.template),
    getFacets(sec.template, {}),
    browseTemplate(sec.template, {}, section === 'beauty' ? 'score' : 'new', 1),
    loadLatestStream(1, section),
  ]);
  const me = session?.me ?? null;
  const myChannels = session?.channels ?? [];
  const browseHref = `/browse/${sec.template}`;
  const writeEntry = me ? `/publish?template=${sec.template}` : '/login?mode=register';
  const writeNote = me ? `/publish?section=${section}` : '/login?mode=register';

  // 分类入口：有数据用真实计数；还没有数据就用模板的建议分类
  const cats =
    facets && facets.children.length > 0
      ? facets.children.slice(0, 10).map((c) => ({ name: c.name, path: c.path, count: c.count }))
      : (tpl?.categoryHints ?? []).map((h) => ({ name: h, path: h, count: 0 }));
  const shelf = featured.blocks.filter((b) => b.coverImageUrl).slice(0, 3);

  return (
    <main data-section={section} className="mx-auto max-w-screen-2xl px-4 py-6 sm:px-6 sm:py-8">
      <section className="bw-hero bw-plate-0 mb-8 grid items-center gap-8 overflow-hidden rounded-2xl px-6 py-10 sm:px-10 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="bw-on-plate-muted mb-2 text-sm">{t('name')}</p>
          <h1 className="bw-heading text-3xl leading-tight sm:text-[40px]">
            {t('heroLine1')}
            <br />
            {t('heroLine2')}
          </h1>
          <p className="bw-on-plate-muted mt-3 max-w-[30em]">{t('subtitle', { count: facets?.total ?? 0 })}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href={browseHref} className="bw-btn">
              {t('browseCta')}
            </Link>
            <Link href={writeEntry} className="bw-btn-ghost px-4 py-2 text-sm">
              {t('writeCta')}
            </Link>
          </div>
        </div>
        {shelf.length > 0 && (
          <div className="hidden items-end justify-end gap-6 lg:flex">
            {shelf.map((b) => (
              <Link
                key={b.documentId}
                href={`/block/${b.documentId}`}
                className="block h-40 w-36 transition-transform duration-200 ease-out hover:-translate-y-1"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 外链图片 */}
                <img
                  src={b.coverImageUrl}
                  alt={b.excerpt}
                  className={b.facetBrand ? 'bw-product-img h-full w-full' : 'h-full w-full rounded-xl object-cover'}
                />
              </Link>
            ))}
          </div>
        )}
      </section>

      {cats.length > 0 && (
        <nav className="-mx-1 mb-8 flex gap-2 overflow-x-auto px-1 pb-1" aria-label={ts('categories')}>
          <Link href={browseHref} className="bw-badge" aria-current="true">
            {ts('all')}
          </Link>
          {cats.map((c) => (
            <Link key={c.path} href={`${browseHref}?category=${encodeURIComponent(c.path)}`} className="bw-badge">
              {c.name}
              {c.count > 0 && <span className="bw-count">{c.count.toLocaleString()}</span>}
            </Link>
          ))}
        </nav>
      )}

      <section className="mb-12">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="bw-heading text-xl text-base-content">{t('featured')}</h2>
          {featured.total > 0 && (
            <Link href={browseHref} className="text-sm text-base-content/60 hover:text-base-content">
              {ts('seeAll', { count: featured.total })} →
            </Link>
          )}
        </div>
        {featured.blocks.length === 0 ? (
          <EmptyCard text={t('emptyFeatured')} cta={t('writeCta')} href={writeEntry} />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 lg:gap-6">
            {featured.blocks.slice(0, 8).map((b) => (
              <BlockCard key={b.documentId} block={b} myChannels={myChannels} showConnect={!!me} />
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-base-300 pb-2.5">
          <h2 className="bw-heading text-xl text-base-content">{t('notes')}</h2>
          <Link href={writeNote} className="text-sm text-base-content/60 hover:text-base-content">
            {t('writeNoteCta')} →
          </Link>
        </div>
        {notes.items.length === 0 ? (
          <EmptyCard text={t('emptyNotes')} cta={t('writeNoteCta')} href={writeNote} />
        ) : (
          <FeedStream
            tab="latest"
            section={section}
            initial={notes}
            myChannels={myChannels}
            canConnect={!!me}
            canReact={!!me}
          />
        )}
      </section>
    </main>
  );
}

function EmptyCard({ text, cta, href }: { text: string; cta: string; href: string }) {
  return (
    <div className="bw-plate-1 bw-on-plate flex flex-col items-start gap-4 rounded-2xl px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
      <p className="max-w-[36em]">{text}</p>
      <Link href={href} className="bw-btn shrink-0">
        {cta}
      </Link>
    </div>
  );
}
