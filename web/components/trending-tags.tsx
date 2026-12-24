import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { getTrendingTags } from '@/app/actions/tags';

/**
 * 热门话题条。没有任何标签时整块不渲染 —— 空的榜单比没有榜单更糟。
 */
export async function TrendingTags({ limit = 12 }: { limit?: number }) {
  const tags = await getTrendingTags(limit);
  if (tags.length === 0) return null;

  const t = await getTranslations('Tag');

  return (
    <section className="mb-8">
      <h2 className="mb-3 bw-sep">{t('trending')}</h2>
      <div className="flex flex-wrap gap-2">
        {tags.map((tag) => (
          <Link
            key={tag.documentId}
            href={`/tag/${tag.slug}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-base-300 px-3 py-1 text-xs text-base-content/70 transition-colors hover:border-primary/40 hover:text-primary"
          >
            {tag.color && (
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tag.color }} />
            )}
            #{tag.name}
            <span className="text-base-content/35 tabular-nums">{tag.blockCount}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
