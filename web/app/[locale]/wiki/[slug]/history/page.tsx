/**
 * Wiki 页的修改历史：每一版是谁、什么时候、改了什么（修改说明）。
 * 与页面本身同一可见性：草稿页只有管理员和维护者能看。
 */
import Link from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getWikiHistory } from '@/app/actions/wiki';
import { TimeAgo } from '@/components/time-ago';
import type { WikiRevisionMeta } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ACTION_KEY: Record<WikiRevisionMeta['action'], string> = {
  create: 'actionCreate',
  update: 'actionUpdate',
  revert: 'actionRevert',
  baseline: 'actionBaseline',
};

export default async function WikiHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const pageNo = Math.max(1, parseInt(pageParam ?? '1', 10) || 1);
  const t = await getTranslations('Wiki');
  const h = await getWikiHistory(slug, pageNo);
  if (!h) notFound();

  const hasOlder = pageNo * h.pageSize < h.total;

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="mb-8">
        <Link href={`/wiki/${slug}`} className="bw-sep hover:text-base-content">
          ← {h.page.title}
        </Link>
        <h1 className="mt-3 text-lg font-medium tracking-tight">{t('historyTitle', { title: h.page.title })}</h1>
        {h.page.maintainers.length > 0 && (
          <p className="mt-1 text-xs bw-muted">
            {t('maintainersLabel')}: {h.page.maintainers.join(', ')}
          </p>
        )}
      </header>

      <ol className="divide-y divide-base-300 border-y border-base-300">
        {h.revisions.map((r) => (
          <li key={r.version} className="flex items-start gap-4 py-3 text-sm">
            <Link
              href={`/wiki/${slug}/history/${r.version}`}
              className="w-16 shrink-0 font-medium text-primary hover:underline"
            >
              {t('versionLabel', { version: r.version })}
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-base-content/80">
                <span className="rounded bg-base-200 px-1.5 py-0.5 text-xs text-base-content">
                  {t(ACTION_KEY[r.action])}
                </span>
                <span>{r.editorName ?? t('unknownEditor')}</span>
                <TimeAgo date={r.createdAt} className="text-xs bw-muted" />
                {r.version === h.page.version && (
                  <span className="text-xs text-success">{t('currentVersion')}</span>
                )}
              </div>
              <p className="mt-1 truncate text-xs bw-muted">
                {r.action === 'revert' && r.revertedFrom
                  ? t('revertedFrom', { version: r.revertedFrom })
                  : r.summary || t('noSummary')}
              </p>
            </div>
          </li>
        ))}
      </ol>

      <nav className="mt-6 flex justify-between text-xs">
        {pageNo > 1 ? (
          <Link href={`/wiki/${slug}/history?page=${pageNo - 1}`} className="bw-btn-ghost">
            {t('newerVersions')}
          </Link>
        ) : (
          <span />
        )}
        {hasOlder && (
          <Link href={`/wiki/${slug}/history?page=${pageNo + 1}`} className="bw-btn-ghost">
            {t('olderVersions')}
          </Link>
        )}
      </nav>
    </main>
  );
}
