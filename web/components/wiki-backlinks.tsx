import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { TimeAgo } from '@/components/time-ago';
import { getWikiBacklinks } from '@/app/actions/wiki';

/**
 * 「被 N 条内容引用」—— Wiki 作为权威锚点的价值体现。
 * 没有反链时整块不渲染：一个写着「被 0 条引用」的区块只会让页面显得冷清。
 */
export async function WikiBacklinks({ slug }: { slug: string }) {
  const { items, total } = await getWikiBacklinks(slug);
  if (total === 0) return null;

  const t = await getTranslations('Wiki');

  return (
    <section className="mt-12 border-t border-base-300/60 pt-6">
      <h2 className="mb-3 bw-sep">{t('backlinksHeading', { count: total })}</h2>
      <ul className="space-y-2">
        {items.map((ref) => (
          <li key={ref.blockDocumentId}>
            <Link
              href={`/block/${ref.blockDocumentId}`}
              className="group flex flex-col gap-0.5 rounded-lg border border-base-200 px-3 py-2 transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <span className="line-clamp-2 text-sm leading-relaxed text-base-content/80">
                {ref.blockExcerpt || t('untitledRef')}
              </span>
              <span className="text-[11px] text-base-content/45">
                {ref.creatorName}
                {ref.creatorName && ' · '}
                <TimeAgo date={ref.createdAt} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {total > items.length && (
        <p className="mt-2 text-xs text-base-content/40">
          {t('backlinksMore', { count: total - items.length })}
        </p>
      )}
    </section>
  );
}
