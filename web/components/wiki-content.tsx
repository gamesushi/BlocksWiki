import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { RenderBlocks } from '@/lib/render-blocks';
import { sourceHost } from '@/lib/markdown';
import { OpinionSlot } from '@/components/opinion-slot';
import type { ResolvedItem } from '@/app/actions/wiki';
import type { NameCard } from '@/lib/display-name';

/** 友好格式化产品数量：60169 → "6.0万+"，67 → "67"，3401 → "3401" */
function fmtCount(n: number): string {
  if (n >= 10_000) return `${(n / 10_000).toFixed(1).replace(/\.0$/, '')}万+`;
  return String(n);
}

/** 包裹图标（cube/box icon for products） */
function CubeIcon() {
  return (
    <svg
      className="h-3.5 w-3.5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
      <line x1="12" y1="22.08" x2="12" y2="12" />
    </svg>
  );
}

/**
 * 渲染 Wiki 页的有序 items。
 * text → 编辑性散文；block → 内嵌 Block 摘要 + 溯源链接；
 * 连续相邻的 channel → 合并为一个卡片按钮网格。
 * 引用失效（已删除 / private 无权）→ 占位符，不报错。
 *
 * 注意：本组件必须是 Server Component（不能加 'use client'）。
 * 因为 resolveWikiItems 一次性返回数百个 block，若本组件是 client component，
 * 这些对象需经 RSC 序列化边界传到客户端，个别大对象会丢失 → 表现为「已移除」占位。
 * Server Component 下数据只在服务端流转，直接渲染为 HTML，杜绝该问题。
 */
export async function WikiContent({
  items,
  slug,
  avatars = {},
}: {
  items: ResolvedItem[];
  /** 评价槽位「展开更多」要靠它定位页面 */
  slug: string;
  /** 评价作者的头像映射，由页面一次批量取好 */
  avatars?: Record<string, NameCard>;
}) {
  const t = await getTranslations('Wiki');
  const c = await getTranslations('Common');

  // 把相邻的 channel item 聚合成组，便于网格布局；其余 item 原样保留顺序。
  const segments: Array<
    | { kind: 'other'; item: ResolvedItem }
    | { kind: 'channels'; items: ResolvedItem[] }
  > = [];
  let i = 0;
  while (i < items.length) {
    if (items[i].type === 'channel') {
      const group: ResolvedItem[] = [];
      while (i < items.length && items[i].type === 'channel') {
        group.push(items[i]);
        i++;
      }
      segments.push({ kind: 'channels', items: group });
    } else {
      segments.push({ kind: 'other', item: items[i] });
      i++;
    }
  }

  return (
    <div className="space-y-8">
      {segments.map((seg, si) => {
        if (seg.kind === 'channels') {
          return (
            <div key={si} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {seg.items.map((item, ci) => {
                if (item.type !== 'channel') return null;
                if (!item.channel) {
                  return (
                    <p
                      key={ci}
                      className="rounded-lg border border-dashed border-base-300 px-4 py-3 text-xs text-base-content/50"
                    >
                      {t('removedChannelRef')}
                    </p>
                  );
                }
                const count = item.channel.connectionCount ?? 0;
                return (
                  <Link
                    key={ci}
                    href={`/channel/${item.channel.slug}`}
                    className="group flex flex-col gap-2 rounded-xl border border-base-200 bg-base-50/40 p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/5 hover:shadow-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold tracking-tight text-base-content transition-colors group-hover:text-primary">
                        {item.channel.title}
                      </span>
                      {item.note && (
                        <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] leading-none text-primary/80">
                          {item.note}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs text-base-content/45">
                      <CubeIcon />
                      {fmtCount(count)} 产品
                    </span>
                  </Link>
                );
              })}
            </div>
          );
        }

        const item = seg.item;
        if (item.type === 'opinions') {
          return (
            <OpinionSlot
              key={si}
              slug={slug}
              slot={item.slot}
              heading={item.heading}
              top={item.top}
              total={item.total}
              avatars={avatars}
            />
          );
        }

        if (item.type === 'text') {
          return (
            <div key={si} className="prose-neutral max-w-none">
              <RenderBlocks content={item.content} />
            </div>
          );
        }

        if (item.type === 'block' && item.own) {
          // 本页自有的文字段：读起来就是正文；悬停时露出"复用这段"，去它的 Block 页可以引用、连结
          if (!item.content?.blocks?.length) return null;
          return (
            <div key={si} className="group relative">
              <RenderBlocks content={item.content} />
              <Link
                href={`/block/${item.blockId}`}
                className="absolute -right-1 -top-6 hidden rounded-md bg-base-100 px-2 py-0.5 text-[11px] text-base-content/50 shadow-sm ring-1 ring-base-300 hover:text-base-content group-hover:inline-block group-focus-within:inline-block focus:inline-block"
              >
                {t('reuseText')}
              </Link>
            </div>
          );
        }

        if (item.type === 'block') {
          if (!item.block) {
            return (
              <p
                key={si}
                className="rounded-lg border border-dashed border-base-300 px-4 py-3 text-xs text-base-content/50"
              >
                {t('removedBlockRef')}
              </p>
            );
          }
          return (
            <figure key={si} className="bw-card group p-5 [overflow-wrap:anywhere]">
              {item.note && <figcaption className="mb-3 bw-sep">{item.note}</figcaption>}
              {item.product && item.block.coverImageUrl ? (
                <div className="flex items-start gap-4">
                  <Link href={`/block/${item.block.documentId}`} className="shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element -- Brand-hosted product image */}
                    <img src={item.block.coverImageUrl} alt={item.block.excerpt} loading="lazy" referrerPolicy="no-referrer"
                      className="size-20 rounded-lg bg-white object-contain sm:size-28" />
                  </Link>
                  <div className="min-w-0 space-y-2 text-sm">
                    <Link href={`/block/${item.block.documentId}`} className="bw-title text-base hover:underline">
                      {item.block.excerpt}
                    </Link>
                    {item.product.volume && <p className="bw-muted">{item.product.volume}</p>}
                    {item.content && <RenderBlocks content={{
                      blocks: item.content.blocks.filter(b => b.type === 'paragraph').slice(0, 1),
                    }} />}
                  </div>
                </div>
              ) : item.content?.blocks?.length ? (
                <div className="text-[15px]">
                  <RenderBlocks content={item.content} />
                </div>
              ) : (
                <p className="whitespace-pre-line text-sm leading-relaxed text-base-content/80">{item.block.excerpt}</p>
              )}
              <Link
                href={`/block/${item.block.documentId}`}
                className="mt-3 inline-flex items-center gap-1 text-xs bw-muted hover:text-base-content"
              >
                {t('viewBlock')}
                <span className="transition-transform group-hover:translate-x-0.5">→</span>
              </Link>
              {item.block.sourceUrl &&
                (() => {
                  const h = sourceHost(item.block.sourceUrl);
                  return h ? (
                    <span className="ml-2 text-xs bw-muted">
                      · {c('source')}{' '}
                      <a
                        href={item.block.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-base-content"
                      >
                        {h}
                      </a>
                    </span>
                  ) : null;
                })()}
            </figure>
          );
        }

        // 单条 channel（理论上已被聚合成 channels 段，此处兜底）
        if (!item.channel) {
          return (
            <p
              key={si}
              className="rounded-lg border border-dashed border-base-300 px-4 py-3 text-xs text-base-content/50"
            >
              {t('removedChannelRef')}
            </p>
          );
        }
        return (
          <Link
            key={si}
            href={`/channel/${item.channel.slug}`}
            className="group flex flex-col gap-2 rounded-xl border border-base-200 bg-base-50/40 p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/5 hover:shadow-sm"
          >
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-base-content transition-colors group-hover:text-primary">
                {item.channel.title}
              </span>
              {item.note && (
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] leading-none text-primary/80">
                  {item.note}
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-base-content/45">
              <CubeIcon />
              {fmtCount(item.channel.connectionCount ?? 0)} 产品
            </span>
          </Link>
        );
      })}
    </div>
  );
}
