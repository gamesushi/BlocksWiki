/**
 * 分类浏览页（如 /browse/beauty）：左侧按分类 / 地区 / 品牌筛选，右侧单品网格。
 * 筛选状态全在 URL 里（?category=&brand=&region=&sort=），可分享、可后退。
 */
import Link from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession } from '@/app/actions/auth';
import { browseTemplate, getFacets, getTemplate, type BrowseFilters, type BrowseSort } from '@/app/actions/templates';
import { PaginatedBlocks } from '@/components/paginated-blocks';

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
  const sort: BrowseSort = sp.sort === 'new' ? 'new' : 'score';
  const cur: Search = { ...filters, sort: sort === 'new' ? 'new' : undefined };

  const [session, facets, first] = await Promise.all([
    getSession(),
    getFacets(key, filters),
    browseTemplate(key, filters, sort, 1),
  ]);

  // 区域字段的展示文案：存库值是中文（导入数据），展示走词典；词典没有的原样显示
  const regionLabel = (v: string) => (tt.has(`options.region.${v}`) ? tt(`options.region.${v}`) : v);
  const crumbs = filters.category ? filters.category.split('/') : [];

  const filtersPanel = (
    <>
          {facets && facets.children.length > 0 && (
            <section>
              <h2 className="bw-sep mb-2">{crumbs.length ? t('subcategory') : t('category')}</h2>
              <ul className="space-y-1">
                {facets.children.map((c) => (
                  <li key={c.path}>
                    <Link
                      href={hrefWith(key, cur, { category: c.path })}
                      className="flex justify-between gap-2 rounded px-2 py-1 hover:bg-base-200"
                    >
                      <span className="truncate">{c.name}</span>
                      <span className="text-xs bw-muted">{c.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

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
                      className={on ? 'bw-badge border-primary text-primary' : 'bw-badge'}
                    >
                      {regionLabel(r.name)} <span className="text-base-content/40">{r.count}</span>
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
                <Link
                  href={hrefWith(key, cur, { brand: undefined })}
                  className="mb-2 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary"
                >
                  {filters.brand} ✕
                </Link>
              )}
              <ul className="max-h-96 space-y-0.5 overflow-y-auto pr-1">
                {facets.brands.slice(0, 40).map((b) => (
                  <li key={b.name}>
                    <Link
                      href={hrefWith(key, cur, { brand: b.name })}
                      className={`flex justify-between gap-2 rounded px-2 py-0.5 hover:bg-base-200 ${
                        filters.brand === b.name ? 'text-primary' : ''
                      }`}
                    >
                      <span className="truncate">{b.name}</span>
                      <span className="text-xs bw-muted">{b.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
    </>
  );

  return (
    <main className="px-6 py-10">
      <header className="mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{tt('title')}</h1>
        <span className="text-sm bw-muted">{t('itemCount', { count: first.total })}</span>
        <div className="ml-auto flex gap-1 text-xs">
          <Link
            href={hrefWith(key, cur, { sort: undefined })}
            className={sort === 'score' ? 'bw-badge border-primary text-primary' : 'bw-badge'}
          >
            {t('sortScore')}
          </Link>
          <Link
            href={hrefWith(key, cur, { sort: 'new' })}
            className={sort === 'new' ? 'bw-badge border-primary text-primary' : 'bw-badge'}
          >
            {t('sortNew')}
          </Link>
        </div>
      </header>

      {/* 分类面包屑 */}
      <nav className="mb-6 flex flex-wrap items-center gap-1 text-sm" aria-label={t('category')}>
        <Link href={hrefWith(key, cur, { category: undefined })} className="hover:text-primary">
          {t('all')}
        </Link>
        {crumbs.map((seg, i) => {
          const path = crumbs.slice(0, i + 1).join('/');
          const last = i === crumbs.length - 1;
          return (
            <span key={path} className="inline-flex items-center gap-1">
              <span className="text-base-content/30">›</span>
              {last ? (
                <span className="font-medium text-primary">{seg}</span>
              ) : (
                <Link href={hrefWith(key, cur, { category: path })} className="hover:text-primary">
                  {seg}
                </Link>
              )}
            </span>
          );
        })}
      </nav>

      <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        {/* 手机上筛选折叠起来，避免把单品挤到很下面；桌面端常驻左栏 */}
        <details className="rounded-lg border border-base-300 px-4 py-3 text-sm lg:hidden">
          <summary className="cursor-pointer select-none font-medium">{t('filters')}</summary>
          <div className="mt-4 space-y-8">{filtersPanel}</div>
        </details>
        <aside className="hidden space-y-8 text-sm lg:sticky lg:top-24 lg:block lg:self-start">{filtersPanel}</aside>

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
