'use client';

/**
 * 网格卡片（浏览、搜索、个人页、频道等）。
 * 柜台主题：白色圆角卡，衬板缩略图 + 品牌 / 名称 / 分类。
 * Are.na 主题：同一结构，卡片透明、缩略图细框直角、元信息等宽（全部由主题令牌控制）。
 */
import Link from '@/i18n/navigation';
import { createContext, useContext, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ConnectButton } from '@/components/connect-button';
import { BlockCover } from '@/components/block-cover';
import { sourceHost } from '@/lib/markdown';
import type { Block, Channel } from '@/lib/types';

export type MyChannel = Pick<Channel, 'documentId' | 'title' | 'slug'>;

const SampleCounts = createContext<Record<string, number>>({});

export function PreviewSampleCounts({ counts, children }: { counts: Record<string, number>; children: ReactNode }) {
  return <SampleCounts value={counts}>{children}</SampleCounts>;
}

/** 单品名：摘要通常是"品牌 名称"，去掉品牌前缀 */
export function productName(block: Pick<Block, 'excerpt' | 'facetBrand'>): string {
  const ex = block.excerpt ?? '';
  const brand = block.facetBrand ?? '';
  return brand && ex.toLowerCase().startsWith(brand.toLowerCase()) ? ex.slice(brand.length).trim() || ex : ex;
}

export function ProductLine({ block }: { block: Pick<Block, 'facetCategory'> }) {
  const leaf = block.facetCategory?.split('/').pop();
  return leaf ? <div className="mt-auto pt-2 text-xs"><span className="bw-tag">{leaf}</span></div> : null;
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
  const isProduct = block.templateKey === 'beauty' || !!block.facetBrand;
  const counts = useContext(SampleCounts);
  const commentCount = (block.commentCount ?? 0) + (counts[block.documentId] ?? 0);
  const kicker = block.facetBrand;
  return (
    <li className="flex flex-col">
      <Link href={`/block/${block.documentId}`} className="bw-card bw-card-hover flex flex-1 flex-col">
        <div className="bw-thumb aspect-square">
          <BlockCover block={block} className="h-full w-full" />
        </div>
        {isProduct && (
          <div className="flex flex-1 flex-col px-1.5 pb-1 pt-3">
            {kicker && <div className="bw-meta truncate text-xs text-base-content/50">{kicker}</div>}
            <div className="bw-title mt-0.5 line-clamp-3 sm:line-clamp-2 text-[15px] leading-snug text-base-content">
              {productName(block)}
            </div>
            <ProductLine block={block} />
          </div>
        )}
      </Link>

      {(block.creatorName || block.connectionCount > 0 || commentCount > 0 || showConnect || (srcHost && !isProduct)) && (
        <div className="mt-2 flex items-center justify-between gap-2 px-1.5">
          <div className="bw-meta flex min-w-0 gap-2 text-[11px] text-base-content/55">
            {block.creatorName && (
              <Link href={`/user/${block.creatorName}`} className="truncate hover:text-base-content">
                {block.creatorName}
              </Link>
            )}
            {block.connectionCount > 0 && <span>{block.connectionCount} {t('references')}</span>}
            {commentCount > 0 && <span>{commentCount} {t('comments')}</span>}
            {srcHost && !isProduct && (
              <a href={block.sourceUrl ?? undefined} target="_blank" rel="noopener noreferrer" className="truncate hover:text-base-content">
                ↗ {srcHost}
              </a>
            )}
          </div>
          {showConnect && <ConnectButton blockId={block.documentId} myChannels={myChannels} />}
        </div>
      )}
    </li>
  );
}
