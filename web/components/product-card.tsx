/**
 * 产品卡片：消费 productAttrs 结构化数据，渲染为视觉化的产品信息卡。
 * 用于 block 详情页——当 block.productAttrs 存在时，在正文顶部插入此卡片。
 *
 * 设计要点：
 * - 分类路径 → 面包屑式可点击标签（彩妝 › 眉彩 › 眉筆），点击搜同类
 * - 品牌名 → 可点击，搜同品牌
 * - 评分 → 星级 + 数值（cosme 7 星制）
 * - 标签 → 可点击芯片组，点击搜同标签
 * - 地区/来源 → 小徽章（地区也可点）
 * - 整体走 daisyUI 主题令牌，切换 data-theme 自动适配
 */
import Link from '@/i18n/navigation';
import type { ProductAttrs } from '@/lib/types';

/** 生成搜索链接的 URL */
function searchUrl(q: string) {
  return `/search?q=${encodeURIComponent(q)}`;
}

/* ── 子组件 ── */

/** 面包屑分类：["彩妝", "眉彩", "眉筆"] → 彩妝 › 眉彩 › 眉筆（每段可点击） */
function CategoryBreadcrumb({ path }: { path: string[] }) {
  if (!path.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs">
      {path.map((seg, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {i > 0 && <span className="text-base-content/25">›</span>}
          <Link
            href={searchUrl(seg)}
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

/** cosme 7 星评分条 */
function RatingBar({
  rating,
  bestRating = 7,
  reviewCount,
}: {
  rating: number | null;
  bestRating?: number;
  reviewCount: number | null;
}) {
  if (rating == null) return null;
  const pct = bestRating > 0 ? Math.min((rating / bestRating) * 100, 100) : 0;

  return (
    <div className="flex items-center gap-2">
      {/* 分数文字 */}
      <span className="text-sm font-semibold tabular-nums text-base-content">
        {rating.toFixed(1)}
        <span className="ml-0.5 text-[11px] font-normal text-base-content/40">/{bestRating}</span>
      </span>

      {/* 星级条背景 */}
      <div className="h-2 w-28 overflow-hidden rounded-full bg-base-300">
        <div
          className="h-full rounded-full bg-gradient-to-r from-warning to-error transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>

      {reviewCount != null && (
        <span className="text-[11px] text-base-content/40">
          ({reviewCount.toLocaleString()} 篇心得)
        </span>
      )}
    </div>
  );
}

/** 标签芯片行（可点击跳转搜索） */
function TagList({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  // 只展示前 12 个，避免溢出
  const visible = tags.slice(0, 12);
  const rest = tags.length - visible.length;
  return (
    <div className="flex flex-wrap gap-1.5">
      {visible.map((t) => (
        <Link
          key={t}
          href={searchUrl(t)}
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

/* ── 主组件 ── */

export function ProductCard({ attrs, imageUrl }: { attrs: ProductAttrs; imageUrl?: string | null }) {
  const hasImage = imageUrl && imageUrl.trim().length > 0;

  /* 品牌 / 产品名 —— 品牌部分可点击 */
  const brandPart = attrs.brand ? (
    <Link
      href={searchUrl(attrs.brand)}
      className="font-semibold transition-colors hover:text-primary hover:underline"
    >
      {attrs.brand}
    </Link>
  ) : null;
  const namePart = attrs.name || attrs.line || '产品';
  const title = (
    <>
      {brandPart}{brandPart && attrs.name ? ' ' : ''}{namePart}
    </>
  );

  return (
    <div className="mb-6 overflow-hidden rounded-xl border border-base-300 bg-base-100 shadow-sm">
      {/* ── 产品图 ── */}
      {hasImage && (
        <div className="flex items-center justify-center border-b border-base-300 bg-white p-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl!}
            alt={[attrs.brand, attrs.name].filter(Boolean).join(' ') || attrs.line || '产品'}
            className="max-h-64 w-auto rounded-lg object-contain shadow-sm"
            loading="lazy"
          />
        </div>
      )}

      {/* ── 信息区 ── */}
      <div className="space-y-3.5 p-5">
        {/* 品牌名 / 产品名 */}
        <h2 className="text-lg leading-snug tracking-tight text-base-content">
          {title}
        </h2>

        {/* 系列/品线 */}
        {attrs.line && (
          <p className="text-xs text-base-content/50">{attrs.line}</p>
        )}

        {/* 分隔 */}
        <div className="border-t border-base-300/60" />

        {/* 分类面包屑 */}
        <CategoryBreadcrumb path={attrs.categoryPath ?? []} />

        {/* 评分 */}
        <RatingBar rating={attrs.rating} bestRating={attrs.bestRating ?? 7} reviewCount={attrs.reviewCount} />

        {/* 标签 */}
        <TagList tags={attrs.tags ?? []} />

        {/* 底部元信息行：地区 · 来源 · 价格 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-base-content/40">
          {attrs.region && (
            <Link
              href={searchUrl(attrs.region)}
              className="inline-flex items-center gap-1 rounded-full bg-secondary/10 px-2 py-0.5 font-medium transition-colors hover:bg-secondary/20 hover:text-secondary"
            >
              {attrs.region}
            </Link>
          )}
          {attrs.sourceSite && (
            <span>via {attrs.sourceSite}</span>
          )}
          {attrs.price != null && attrs.price !== '' && (
            <span>{String(attrs.price)}</span>
          )}
        </div>

        {/* 来源链接 */}
        {attrs.productUrl && (
          <a
            href={attrs.productUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-[11px] text-primary/70 transition-colors hover:text-primary"
          >
            查看原文 ↗
          </a>
        )}
      </div>
    </div>
  );
}
