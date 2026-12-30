/**
 * 分类浏览页（如 /browse/beauty）。
 * 上：面包屑 + 标题 + 排序；下一级分类是一排 chip（设计稿 C）。
 * 左：地区、品牌筛选（手机上折叠）；右：单品网格。
 * 筛选状态全在 URL 里（?category=&brand=&region=&sort=），可分享、可后退。
 */
import Link from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession } from '@/app/actions/auth';
import { browseTemplate, getFacets, getTemplate, type BrowseFilters, type BrowseSort } from '@/app/actions/templates';
import { PaginatedBlocks } from '@/components/paginated-blocks';
import { sectionForTemplate, sectionOf } from '@/lib/sections';

export const dynamic = 'force-dynamic';

type Search = { category?: string; brand?: string; region?: string; sort?: string };

function hrefWith(key: string, cur: Search, patch: Partial<Search>): string {
  const next = { ...cur, ...patch };
  const qs = new URLSearchParams();
  for (const k of ['category', 'brand', 'region', 'sort'] as const) {
    const v = next[k];
    if (v) qs.set(k, v);
  }
  const s = qs.toString();
  return `/browse/${key}${s ? `?${s}` : ''}`;
}

export default async function BrowseTemplatePage({
  params,
  searchParams,
}: {
  params: Promise<{ template: string }>;
  searchParams: Promise<Search>;
}) {
  const { template: key } = await params;
  const sp = await searchParams;
  const tpl = await getTemplate(key);
  if (!tpl) notFound();

  const t = await getTranslations('Browse');
  const tt = await getTranslations(`Template.${key}`);
  const filters: BrowseFilters = {
    category: sp.category?.trim() || undefined,
    brand: sp.brand?.trim() || undefined,
    region: sp.region?.trim() || undefined,
  };
  const sort: BrowseSort = sp.sort === 'new' ? 'new' : 'brand';
  const cur: Search = { ...filters, sort: sort === 'new' ? 'new' : undefined };

  const [session, facets, first] = await Promise.all([
    getSession(),
    getFacets(key, filters),
    browseTemplate(key, filters, sort, 1),
  ]);

  // 区域字段的展示文案：存库值是中文（导入数据），展示走词典；词典没有的原样显示
  const regionLabel = (v: string) => (tt.has(`options.region.${v}`) ? tt(`options.region.${v}`) : v);
  const crumbs = filters.category ? filters.category.split('/') : [];
  const title = crumbs.length ? crumbs[crumbs.length - 1] : key === 'beauty' ? tt('title') : tt('name');
  const parent = crumbs.length > 1 ? crumbs.slice(0, -1).join('/') : undefined;

  const filtersPanel = (
    <>
      {facets && facets.regions.length > 0 && (
        <section>
          <h2 className="bw-sep mb-2">{tt('fields.region')}</h2>
          <div className="flex flex-wrap gap-1.5">
            {facets.regions.map((r) => {
              const on = filters.region === r.name;
              return (
                <Link
                  key={r.name}
                  href={hrefWith(key, cur, { region: on ? undefined : r.name })}
                  className="bw-badge py-1 text-xs"
                  aria-current={on ? 'true' : undefined}
                >
                  {regionLabel(r.name)} <span className="bw-count">{r.count.toLocaleString()}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {facets && facets.brands.length > 0 && (
        <section>
          <h2 className="bw-sep mb-2">{tt('fields.brand')}</h2>
          {filters.brand && (
            <Link href={hrefWith(key, cur, { brand: undefined })} className="bw-badge mb-2 py-1 text-xs" aria-current="true">
              {filters.brand} <span aria-hidden="true">✕</span>
            </Link>
          )}
          <ul className="max-h-[28rem] overflow-y-auto pr-1">
            {facets.brands.slice(0, 40).map((b) => (
              <li key={b.name}>
                <Link
                  href={hrefWith(key, cur, { brand: b.name })}
                  aria-current={filters.brand === b.name ? 'true' : undefined}
                  className="flex justify-between gap-2 rounded-md px-2 py-1 text-sm text-base-content/80 transition-colors duration-150 hover:bg-base-100 hover:text-base-content aria-[current]:font-semibold aria-[current]:text-base-content"
                >
                  <span className="truncate">{b.name}</span>
                  <span className="bw-count">{b.count.toLocaleString()}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );

  const section = sectionForTemplate(key);
  const sectionHref = sectionOf(section)?.href;
  const tsec = await getTranslations('Section');

  return (
    <main data-section={section ?? undefined} className="mx-auto max-w-screen-2xl px-4 py-6 sm:px-6 sm:py-8">
      {/* 面包屑 */}
      <nav className="bw-meta mb-2 flex flex-wrap items-center gap-1 text-xs text-base-content/55" aria-label={t('category')}>
        {sectionHref && (
          <>
            <Link href={sectionHref} className="hover:text-base-content">
              {tsec(`${section}.name`)}
            </Link>
            <span aria-hidden="true">/</span>
          </>
        )}
        <Link href={hrefWith(key, cur, { category: undefined })} className="hover:text-base-content">
          {t('allItems')}
        </Link>
        {crumbs.slice(0, -1).map((seg, i) => (
          <span key={seg + i} className="inline-flex items-center gap-1">
            <span aria-hidden="true">/</span>
            <Link href={hrefWith(key, cur, { category: crumbs.slice(0, i + 1).join('/') })} className="hover:text-base-content">
              {seg}
            </Link>
          </span>
        ))}
      </nav>

      <header className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-3">
        <h1 className="bw-heading text-3xl leading-tight text-base-content sm:text-4xl">{title}</h1>
        <span className="bw-meta pb-1 text-sm text-base-content/50">{t('itemCount', { count: first.total })}</span>
        <div className="ml-auto flex gap-1.5">
          <Link href={hrefWith(key, cur, { sort: undefined })} className="bw-badge py-1 text-xs" aria-current={sort === 'brand' ? 'true' : undefined}>
            {tt('fields.brand')}
          </Link>
          <Link href={hrefWith(key, cur, { sort: 'new' })} className="bw-badge py-1 text-xs" aria-current={sort === 'new' ? 'true' : undefined}>
            {t('sortNew')}
          </Link>
        </div>
      </header>

      {/* 下一级分类：一排 chip，可横向滑动 */}
      {facets && facets.children.length > 0 && (
        <div className="-mx-1 mb-6 flex gap-2 overflow-x-auto px-1 pb-1">
          <Link href={hrefWith(key, cur, { category: parent })} className="bw-badge" aria-current="true">
            {t('all')}
          </Link>
          {facets.children.map((c) => (
            <Link key={c.path} href={hrefWith(key, cur, { category: c.path })} className="bw-badge">
              {c.name}
              <span className="bw-count">{c.count.toLocaleString()}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* 手机上筛选折叠起来，避免把单品挤到很下面；桌面端常驻左栏 */}
        <details className="rounded-xl border border-base-300 bg-base-100 px-4 py-3 text-sm lg:hidden">
          <summary className="cursor-pointer select-none font-medium">{t('filters')}</summary>
          <div className="mt-4 space-y-8">{filtersPanel}</div>
        </details>
        <aside className="hidden space-y-8 lg:sticky lg:top-20 lg:block lg:self-start">{filtersPanel}</aside>

        <section className="min-w-0">
          {first.blocks.length === 0 ? (
            <p className="text-sm bw-muted">{t('empty')}</p>
          ) : (
            <PaginatedBlocks
              key={JSON.stringify(cur)}
              initialBlocks={first.blocks}
              initialHasMore={first.hasMore}
              myChannels={session?.channels ?? []}
              showConnect={!!session?.me}
              loadMore={browseTemplate.bind(null, key, filters, sort)}
            />
          )}
        </section>
      </div>
    </main>
  );
}
