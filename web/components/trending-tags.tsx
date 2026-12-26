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
    <section className="min-w-0">
      <h2 className="bw-sep mb-2">{t('trending')}</h2>
      <div className="flex flex-wrap gap-1.5">
        {tags.map((tag) => (
          <Link
            key={tag.documentId}
            href={`/tag/${tag.slug}`}
            className="bw-badge py-1 text-xs"
          >
            #{tag.name}
            <span className="bw-count">{tag.blockCount.toLocaleString()}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
