'use client';

/**
 * 网格卡片（浏览、搜索、个人页、频道等）。
 * 柜台主题：白色圆角卡，衬板缩略图 + 品牌 / 名称 / 评分 / 分类。
 * Are.na 主题：同一结构，卡片透明、缩略图细框直角、元信息等宽（全部由主题令牌控制）。
 */
import Link from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { ConnectButton } from '@/components/connect-button';
import { BlockCover } from '@/components/block-cover';
import { sourceHost } from '@/lib/markdown';
import type { Block, Channel } from '@/lib/types';

export type MyChannel = Pick<Channel, 'documentId' | 'title' | 'slug'>;

/** 单品名：摘要通常是"品牌 名称"，去掉品牌前缀 */
export function productName(block: Pick<Block, 'excerpt' | 'facetBrand'>): string {
  const ex = block.excerpt ?? '';
  const brand = block.facetBrand ?? '';
  return brand && ex.toLowerCase().startsWith(brand.toLowerCase()) ? ex.slice(brand.length).trim() || ex : ex;
}

/** 导入评分是 7 分制（cosme）；facetScore 是 0–1 归一化值 */
export function ProductLine({ block }: { block: Pick<Block, 'facetScore' | 'facetCategory'> }) {
  const scaleHint = useTranslations('Template.beauty')('scaleHint');
  const leaf = block.facetCategory?.split('/').pop();
  if (block.facetScore == null && !leaf) return null;
  return (
    <div className="mt-2 flex items-center justify-between gap-2 text-xs">
      {block.facetScore != null ? (
        <span className="bw-meta font-semibold text-base-content" title={scaleHint}>
          ★ {(block.facetScore * 7).toFixed(1)}
          <span className="font-normal text-base-content/40"> / 7</span>
        </span>
      ) : (
        <span />
      )}
      {leaf && <span className="bw-tag truncate">{leaf}</span>}
    </div>
  );
}

export function BlockCard({
  block,
  myChannels,
  showConnect,
}: {
  block: Block;
  myChannels: MyChannel[];
  showConnect: boolean;
}) {
  const srcHost = block.sourceUrl ? sourceHost(block.sourceUrl) : null;
  const t = useTranslations('Common');
  const tt = useTranslations('Template');
  const isProduct = !!block.templateKey || !!block.facetBrand;
  const isBeauty = block.templateKey === 'beauty' || (!block.templateKey && !!block.facetBrand);
  // 卡片小字：美妆是品牌；地点是类型（景点/美食…）；菜谱是末级分类
  const kicker = isBeauty
    ? block.facetBrand
    : block.templateKey === 'travel' && block.facetBrand
      ? tt.has(`travel.options.placeType.${block.facetBrand}`)
        ? tt(`travel.options.placeType.${block.facetBrand}`)
        : block.facetBrand
      : block.facetCategory?.split('/').pop();

  return (
    <li className="flex flex-col">
      <Link href={`/block/${block.documentId}`} className="bw-card bw-card-hover block">
        <div className="bw-thumb aspect-square">
          <BlockCover block={block} className="h-full w-full" />
        </div>
        {isProduct && (
          <div className="px-1.5 pb-1 pt-3">
            {kicker && <div className="bw-meta truncate text-xs text-base-content/50">{kicker}</div>}
            <div className="bw-title mt-0.5 line-clamp-2 text-[15px] leading-snug text-base-content">
              {isBeauty ? productName(block) : block.excerpt}
            </div>
            {isBeauty && <ProductLine block={block} />}
          </div>
        )}
      </Link>

      {/* 元信息行：单品卡已在卡内展示主要信息，这里只留作者和连结数 */}
      <div className="mt-2 flex items-center justify-between gap-2 px-1.5">
        <span className="bw-meta min-w-0 flex-1 truncate text-[11px] leading-relaxed text-base-content/45">
          <Link href={`/user/${block.creatorName}`} className="transition-colors hover:text-base-content">
            {block.creatorName}
          </Link>
          <span className="text-base-content/25"> · </span>
          <span>
            {block.connectionCount} {t('references')}
          </span>
          {block.commentCount > 0 && (
            <>
              <span className="text-base-content/25"> · </span>
              <span>
                {block.commentCount} {t('comments')}
              </span>
            </>
          )}
          {srcHost && !isProduct && (
            <>
              <span className="text-base-content/25"> · </span>
              <a
                href={block.sourceUrl ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-base-content"
              >
                ↗ {srcHost}
              </a>
            </>
          )}
        </span>
        {showConnect && <ConnectButton blockId={block.documentId} myChannels={myChannels} />}
      </div>
    </li>
  );
}
