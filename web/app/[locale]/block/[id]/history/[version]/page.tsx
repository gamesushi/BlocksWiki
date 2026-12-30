/**
 * 共管 Block 某一版：与上一版逐行对比（单品属性 + 正文），有编辑权的人可回滚到这一版。
 */
import Link from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getBlockRevision } from '@/app/actions/blocks';
import { getTemplate } from '@/app/actions/templates';
import { BlockRevertButton } from '@/components/block-revert-button';
import { TimeAgo } from '@/components/time-ago';
import { RenderBlocks } from '@/lib/render-blocks';
import { blockRevisionLines, diffLines } from '@/lib/block-diff';

export const dynamic = 'force-dynamic';

export default async function BlockRevisionPage({
  params,
}: {
  params: Promise<{ id: string; version: string }>;
}) {
  const { id, version } = await params;
  const v = parseInt(version, 10);
  if (!Number.isInteger(v) || v < 1) notFound();
  const t = await getTranslations('Wiki');
  const tb = await getTranslations('Block');
  const r = await getBlockRevision(id, v);
  if (!r) notFound();

  // 对比时列出模板的可编辑字段（只读的导入字段不会变，不参与对比）
  const tplKey = r.current.templateKey ?? r.previous?.templateKey ?? null;
  const tpl = tplKey ? await getTemplate(tplKey) : null;
  const tt = tplKey ? await getTranslations(`Template.${tplKey}`) : null;
  const fieldLabel: Record<string, { label: string; path: boolean }> = {};
  for (const f of tpl?.fields ?? []) {
    if (!f.readonly && tt) {
      fieldLabel[f.key] = { label: tt.has(`fields.${f.key}`) ? tt(`fields.${f.key}`) : f.key, path: f.type === 'path' };
    }
  }
  const body = tb('diffBody');
  const diff = r.previous
    ? diffLines(blockRevisionLines(r.previous, fieldLabel, body), blockRevisionLines(r.current, fieldLabel, body))
    : null;
  const changed = diff?.some((d) => d.kind !== 'same');
  const isCurrent = v === r.block.revision;

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="mb-8">
        <Link href={`/block/${id}/history`} className="bw-sep hover:text-base-content">
          {t('backToHistory')}
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-medium tracking-tight">
            {r.block.excerpt} · {t('versionLabel', { version: v })}
          </h1>
          {isCurrent && <span className="text-xs text-success">{t('currentVersion')}</span>}
        </div>
        <p className="mt-1 text-xs bw-muted">
          {r.current.editorName ?? t('unknownEditor')} · <TimeAgo date={r.current.createdAt} />
          {r.current.summary ? ` · ${r.current.summary}` : ''}
        </p>
        {r.viewerCan.edit && !isCurrent && (
          <div className="mt-4">
            <BlockRevertButton documentId={id} version={v} baseRevision={r.block.revision} />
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

      {r.current.content && (
        <section>
          <h2 className="bw-sep mb-3">{t('snapshot')}</h2>
          <RenderBlocks content={r.current.content} />
        </section>
      )}
    </main>
  );
}
