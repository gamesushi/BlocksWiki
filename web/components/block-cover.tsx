import type { Block } from '@/lib/types';
import { deriveTitle, hashString } from '@/lib/block-title';

/**
 * Block 题图（填满调用方给的框，框的形状由 .bw-thumb + aspect 决定）。
 *
 * - 单品（有品牌）且有图 → 白底产品照放在衬板上，contain + multiply 让白底融进衬板。
 * - 其他有图的 Block → 照片铺满（cover）。
 * - 没有图 → 文字卡：衬板底色上直接排正文前几行（Are.na 的文字 Block 也是这样），
 *   不再用渐变 + 圆泡装饰。衬板颜色按标题哈希挑，同一条内容颜色稳定。
 *
 * 衬板颜色来自主题令牌（--bw-plate-*）：柜台主题是四种淡色，Are.na 主题全是白色。
 * 纯展示组件（无 hooks），服务端、客户端组件都能用。
 */
export function plateClass(seed: string): string {
  return `bw-plate-${hashString(seed) % 4}`;
}

export function BlockCover({
  block,
  className = '',
  size = 'card',
}: {
  block: Pick<Block, 'coverImageUrl' | 'content' | 'excerpt' | 'blockType'> & {
    facetBrand?: string | null;
    templateKey?: string | null;
  };
  className?: string;
  /** card = 网格卡片；hero = 详情页大图 */
  size?: 'card' | 'hero';
}) {
  const title = deriveTitle(block.content, block.excerpt);
  const plate = plateClass(title || block.excerpt || '');

  if (block.coverImageUrl) {
    // 美妆单品图是白底商品照：放衬板上；菜谱、地点照片直接铺满
    if (block.facetBrand && (!block.templateKey || block.templateKey === 'beauty')) {
      return (
        <div className={`flex items-center justify-center ${plate} ${size === 'hero' ? 'p-10' : 'p-[12%]'} ${className}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- 外链商品图，尺寸不定 */}
          <img src={block.coverImageUrl} alt="" loading="lazy" className="bw-product-img h-full w-full" />
        </div>
      );
    }
    return (
      // eslint-disable-next-line @next/next/no-img-element -- 用户题图可能是任意外链
      <img src={block.coverImageUrl} alt="" loading="lazy" className={`object-cover ${className}`} />
    );
  }

  const text = block.excerpt || title;
  // 字少就排大，字多就排小：卡片里不留大片空衬板，也不截掉太多
  const len = [...(text ?? '')].length;
  const cardSize =
    len <= 24 ? 'text-xl leading-snug sm:text-2xl' : len <= 70 ? 'text-base leading-relaxed sm:text-lg' : 'text-[13px] leading-relaxed sm:text-sm';
  return (
    <div className={`flex ${plate} ${className}`}>
      <p
        className={
          size === 'hero'
            ? 'bw-title line-clamp-6 p-8 text-xl leading-relaxed'
            : `bw-title line-clamp-7 p-4 sm:p-5 ${cardSize}`
        }
      >
        {text}
      </p>
    </div>
  );
}
