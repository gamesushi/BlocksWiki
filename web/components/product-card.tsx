/**
 * 美妆单品卡片：消费 productAttrs（beauty 模板）结构化数据。
 * 用于 block 详情页——当 block.productAttrs 存在时，在正文顶部插入此卡片。
 *
 * - 分类路径 → 面包屑，每段跳到分类浏览页对应分类
 * - 品牌、地区 → 跳到浏览页并按它筛选
 * - 评分 → 条形 + 数值（导入数据为 cosme 7 分制）
 * - 价格（带币种）、容量、肤质、成分、标签
 * - 整体走 daisyUI 主题令牌，切换 data-theme 自动适配
 * 同步服务端组件（可用 useTranslations）。
 */
import Link from '@/i18n/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import type { ProductAttrs } from '@/lib/types';

const BROWSE = '/browse/beauty';

function browseUrl(params: Record<string, string>) {
  return `${BROWSE}?${new URLSearchParams(params)}`;
}

function searchUrl(q: string) {
  return `/search?q=${encodeURIComponent(q)}`;
}

function CategoryBreadcrumb({ path }: { path: string[] }) {
  if (!path.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs">
      {path.map((seg, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {i > 0 && <span className="text-base-content/25">›</span>}
          <Link
            href={browseUrl({ category: path.slice(0, i + 1).join('/') })}
            className={
              i === path.length - 1
                ? 'rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary transition-colors hover:bg-primary/20'
                : 'rounded-full bg-base-200 px-2 py-0.5 text-base-content/60 transition-colors hover:bg-base-300 hover:text-base-content'
            }
          >
            {seg}
          </Link>
        </span>
      ))}
    </div>
  );
}

function RatingBar({
  rating,
  bestRating = 7,
  reviewCount,
  reviewsLabel,
}: {
  rating: number | null;
  bestRating?: number;
  reviewCount: number | null;
  reviewsLabel: string | null;
}) {
  if (rating == null) return null;
  const pct = bestRating > 0 ? Math.min((rating / bestRating) * 100, 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm font-semibold tabular-nums text-base-content">
        {rating.toFixed(1)}
        <span className="ml-0.5 text-[11px] font-normal text-base-content/40">/{bestRating}</span>
      </span>
      <div className="h-2 w-28 overflow-hidden rounded-full bg-base-300">
        <div className="h-full rounded-full bg-gradient-to-r from-warning to-error" style={{ width: `${pct}%` }} />
      </div>
      {reviewCount != null && reviewsLabel && <span className="text-[11px] text-base-content/40">({reviewsLabel})</span>}
    </div>
  );
}

function Chips({ items, max = 12, href }: { items: string[]; max?: number; href: (v: string) => string }) {
  if (!items.length) return null;
  const visible = items.slice(0, max);
  const rest = items.length - visible.length;
  return (
    <div className="flex flex-wrap gap-1.5">
      {visible.map((t) => (
        <Link
          key={t}
          href={href(t)}
          className="inline-block rounded-full border border-base-300 bg-base-100 px-2.5 py-0.5 text-[11px] text-base-content/60 transition-colors hover:border-primary/40 hover:text-primary"
        >
          {t}
        </Link>
      ))}
      {rest > 0 && (
        <span className="inline-flex items-center rounded-full border border-dashed border-base-300 px-2 py-0.5 text-[11px] text-base-content/35">
          +{rest}
        </span>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 text-xs">
      <span className="w-14 shrink-0 text-base-content/45">{label}</span>
      <div className="min-w-0 flex-1 text-base-content/80">{children}</div>
    </div>
  );
}

export function ProductCard({ attrs, imageUrl }: { attrs: ProductAttrs; imageUrl?: string | null }) {
  const t = useTranslations('Template.beauty');
  const format = useFormatter();
  const hasImage = !!imageUrl && imageUrl.trim().length > 0;
  const opt = (field: string, v: string) => (t.has(`options.${field}.${v}`) ? t(`options.${field}.${v}`) : v);

  const namePart = attrs.name || attrs.line || t('untitled');
  const alt = [attrs.brand, attrs.name].filter(Boolean).join(' ') || attrs.line || t('untitled');

  const price =
    typeof attrs.price === 'number'
      ? attrs.currency
        ? format.number(attrs.price, { style: 'currency', currency: attrs.currency, maximumFractionDigits: 0 })
        : format.number(attrs.price)
      : attrs.price
        ? String(attrs.price)
        : null;

  return (
    <div className="mb-6 overflow-hidden rounded-xl border border-base-300 bg-base-100 shadow-sm">
      {hasImage && (
        <div className="flex items-center justify-center border-b border-base-300 bg-white p-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl!} alt={alt} className="max-h-64 w-auto rounded-lg object-contain shadow-sm" loading="lazy" />
        </div>
      )}

      <div className="space-y-3.5 p-5">
        <h2 className="text-lg leading-snug tracking-tight text-base-content">
          {attrs.brand && (
            <Link
              href={browseUrl({ brand: attrs.brand })}
              className="font-semibold transition-colors hover:text-primary hover:underline"
            >
              {attrs.brand}
            </Link>
          )}
          {attrs.brand ? ' ' : ''}
          {namePart}
        </h2>

        {attrs.line && <p className="text-xs text-base-content/50">{attrs.line}</p>}

        <div className="border-t border-base-300/60" />

        <CategoryBreadcrumb path={attrs.categoryPath ?? []} />

        <RatingBar
          rating={attrs.rating}
          bestRating={attrs.bestRating ?? 7}
          reviewCount={attrs.reviewCount}
          reviewsLabel={attrs.reviewCount != null ? t('reviewCount', { count: attrs.reviewCount }) : null}
        />

        <div className="space-y-1.5">
          {(price || attrs.volume) && (
            <Row label={t('fields.price')}>
              {[price, attrs.volume].filter(Boolean).join(' · ')}
            </Row>
          )}
          {attrs.skinTypes && attrs.skinTypes.length > 0 && (
            <Row label={t('fields.skinTypes')}>{attrs.skinTypes.map((s) => opt('skinTypes', s)).join(' / ')}</Row>
          )}
          {attrs.ingredients && attrs.ingredients.length > 0 && (
            <Row label={t('fields.ingredients')}>
              <Chips items={attrs.ingredients} max={20} href={searchUrl} />
            </Row>
          )}
        </div>

        <Chips items={attrs.tags ?? []} href={searchUrl} />

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-base-content/40">
          {attrs.region && (
            <Link
              href={browseUrl({ region: attrs.region })}
              className="inline-flex items-center gap-1 rounded-full bg-secondary/10 px-2 py-0.5 font-medium transition-colors hover:bg-secondary/20 hover:text-secondary"
            >
              {opt('region', attrs.region)}
            </Link>
          )}
          {attrs.sourceSite && <span>{t('via', { site: attrs.sourceSite })}</span>}
        </div>

        {attrs.productUrl && (
          <a
            href={attrs.productUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-[11px] text-primary/70 transition-colors hover:text-primary"
          >
            {t('viewSource')} ↗
          </a>
        )}
      </div>
    </div>
  );
}
