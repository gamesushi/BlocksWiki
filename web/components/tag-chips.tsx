import Link from '@/i18n/navigation';
import type { Tag } from '@/lib/types';

/** 只读标签 chips：链到 /tag/[slug]。用于 block 详情、channel 页等展示场景。 */
export function TagChips({
  tags,
  className,
}: {
  tags?: Tag[];
  className?: string;
}) {
  if (!tags || tags.length === 0) return null;
  return (
    <ul className={`flex flex-wrap gap-1.5 ${className ?? ''}`}>
      {tags.map((tag) => (
        <li key={tag.documentId}>
          <Link
            href={`/tag/${tag.slug}`}
            className="inline-flex items-center gap-1 rounded-full border border-base-300 bg-base-100 px-2.5 py-0.5 text-xs text-base-content/70 transition-colors hover:border-primary/40 hover:text-base-content"
          >
            {tag.color && (
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: tag.color }}
              />
            )}
            {tag.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
