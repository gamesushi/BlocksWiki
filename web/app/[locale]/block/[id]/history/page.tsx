/**
 * 共管 Block（美妆单品、锁定词条）的修改历史。
 * 第 1 版是第一次被编辑前自动补存的原始内容（导入数据）。
 */
import Link from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getBlockHistory } from '@/app/actions/blocks';
import { TimeAgo } from '@/components/time-ago';
import type { BlockRevisionMeta } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ACTION_KEY: Record<BlockRevisionMeta['action'], string> = {
  baseline: 'actionBaseline',
  update: 'actionUpdate',
  revert: 'actionRevert',
};

export default async function BlockHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page: pageParam } = await searchParams;
  const pageNo = Math.max(1, parseInt(pageParam ?? '1', 10) || 1);
  const t = await getTranslations('Wiki');
  const tb = await getTranslations('Block');
  const h = await getBlockHistory(id, pageNo);
  if (!h) notFound();
  const hasOlder = pageNo * h.pagination.pageSize < h.pagination.total;

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="mb-8">
        <Link href={`/block/${id}`} className="bw-sep hover:text-base-content">
          ← {h.block.excerpt}
        </Link>
        <h1 className="mt-3 text-lg font-medium tracking-tight">{tb('historyTitle')}</h1>
      </header>

      {h.revisions.length === 0 ? (
        <p className="text-sm bw-muted">{tb('historyEmpty')}</p>
      ) : (
        <ol className="divide-y divide-base-300 border-y border-base-300">
          {h.revisions.map((r) => (
            <li key={r.version} className="flex items-start gap-4 py-3 text-sm">
              <Link
                href={`/block/${id}/history/${r.version}`}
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
                  {r.version === h.block.revision && <span className="text-xs text-success">{t('currentVersion')}</span>}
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
      )}

      <nav className="mt-6 flex justify-between text-xs">
        {pageNo > 1 ? (
          <Link href={`/block/${id}/history?page=${pageNo - 1}`} className="bw-btn-ghost">
            {t('newerVersions')}
          </Link>
        ) : (
          <span />
        )}
        {hasOlder && (
          <Link href={`/block/${id}/history?page=${pageNo + 1}`} className="bw-btn-ghost">
            {t('olderVersions')}
          </Link>
        )}
      </nav>
    </main>
  );
}
