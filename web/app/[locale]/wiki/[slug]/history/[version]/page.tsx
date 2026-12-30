/**
 * 某一版的详情：与上一版的逐行对比 + 这一版的完整内容。
 * 有编辑权的人可以把页面回滚到这一版（回滚会生成新的一版，不删除历史）。
 */
import Link from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getWikiRevision } from '@/app/actions/wiki';
import { WikiRevertButton } from '@/components/wiki-revert-button';
import { TimeAgo } from '@/components/time-ago';
import { RenderBlocks } from '@/lib/render-blocks';
import { diffLines, revisionLines, type DiffLabels } from '@/lib/wiki-diff';

export const dynamic = 'force-dynamic';

export default async function WikiRevisionPage({
  params,
}: {
  params: Promise<{ slug: string; version: string }>;
}) {
  const { slug, version } = await params;
  const v = parseInt(version, 10);
  if (!Number.isInteger(v) || v < 1) notFound();
  const t = await getTranslations('Wiki');
  const r = await getWikiRevision(slug, v);
  if (!r) notFound();

  const labels: DiffLabels = {
    title: t('diffTitle'),
    intro: t('diffIntro'),
    text: t('itemText'),
    block: 'Block',
    channel: t('itemChannel'),
    opinions: t('itemOpinions'),
  };
  const diff = r.previous
    ? diffLines(revisionLines(r.previous, labels), revisionLines(r.current, labels))
    : null;
  const changed = diff?.some((d) => d.kind !== 'same');
  const isCurrent = v === r.page.version;
  // 快照正文：去掉标题与导语（上面单独渲染），只列 items
  const itemLines = revisionLines({ title: '', intro: null, items: r.current.items }, labels).slice(1);

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="mb-8">
        <Link href={`/wiki/${slug}/history`} className="bw-sep hover:text-base-content">
          {t('backToHistory')}
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-medium tracking-tight">
            {r.page.title} · {t('versionLabel', { version: v })}
          </h1>
          {isCurrent && <span className="text-xs text-success">{t('currentVersion')}</span>}
        </div>
        <p className="mt-1 text-xs bw-muted">
          {r.current.editorName ?? t('unknownEditor')} · <TimeAgo date={r.current.createdAt} />
          {r.current.summary ? ` · ${r.current.summary}` : ''}
        </p>
        {r.viewerCan.edit && !isCurrent && (
          <div className="mt-4">
            <WikiRevertButton slug={slug} version={v} baseVersion={r.page.version} />
          </div>
        )}
      </header>

      <section className="mb-10">
        <h2 className="bw-sep mb-3">{t('compareWithPrevious')}</h2>
        {!diff ? (
          <p className="text-sm bw-muted">{t('firstVersion')}</p>
        ) : !changed ? (
          <p className="text-sm bw-muted">{t('noChanges')}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-base-300 bg-base-200 p-3 font-mono text-xs leading-relaxed text-base-content">
            {diff.map((d, i) => (
              <div
                key={i}
                className={`whitespace-pre-wrap ${
                  d.kind === 'add'
                    ? 'bg-success/15 text-base-content'
                    : d.kind === 'del'
                      ? 'bg-error/15 text-base-content line-through decoration-error/60'
                      : 'text-base-content/50'
                }`}
              >
                {d.kind === 'add' ? '+ ' : d.kind === 'del' ? '- ' : '  '}
                {d.text}
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="bw-sep mb-3">{t('snapshot')}</h2>
        <h3 className="mb-2 text-xl font-medium">{r.current.title}</h3>
        {r.current.intro && (
          <div className="mb-6 border-l-2 border-base-300 pl-4 text-base-content/70">
            <RenderBlocks content={r.current.intro} />
          </div>
        )}
        {itemLines.length > 0 && (
          <ul className="space-y-1 text-sm text-base-content/80">
            {itemLines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
