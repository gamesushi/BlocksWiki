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
    facetCategory?: string | null;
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

  // 没有授权照片时使用通用类别图标，不模拟具体品牌的真实包装。
  if (block.templateKey === 'beauty') {
    const category = block.facetCategory?.split('/').pop() ?? '';
    const jar = ['面霜', '卸妆膏', '身体霜', '泥膜', '眼膜', '唇膜', '棉片'].includes(category);
    const compact = ['粉饼', '腮红膏', '修容膏', '腮红粉'].includes(category);
    const stick = ['唇膏', '颈霜棒', '去角质棒'].includes(category);
    const wand = ['睫毛膏', '染眉膏', '唇油'].includes(category);
    const pencil = ['眼影棒', '唇线笔'].includes(category);
    const tone = ['#a05e61', '#876244', '#497671', '#66618a'][hashString(title) % 4];
    return (
      <div className={`grid place-items-center ${plate} ${className}`} aria-hidden="true">
        <svg className="h-4/5 w-4/5" viewBox="0 0 160 160" stroke={tone} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" fill="white" fillOpacity=".7">
          <ellipse cx="83" cy="136" rx="46" ry="6" stroke="none" fill={tone} fillOpacity=".14" />
          {compact ? (
            <>
              <ellipse cx="80" cy="59" rx="42" ry="37" />
              <ellipse cx="80" cy="59" rx="35" ry="30" fill={tone} fillOpacity=".10" />
              <path d="M68 64l18-18m-8 22 12-12" stroke="white" strokeWidth="4" />
              <path d="M31 107v8a49 20 0 0 0 98 0v-8Z" fill={tone} />
              <ellipse cx="80" cy="107" rx="49" ry="21" />
              <ellipse cx="80" cy="107" rx="39" ry="15" fill={tone} fillOpacity=".45" />
            </>
          ) : stick ? (
            <>
              <path d="M66 70V30q0-8 8-4l16 10q4 3 4 9v25Z" fill={tone} />
              <rect x="62" y="60" width="36" height="35" rx="3" />
              <rect x="58" y="86" width="44" height="49" rx="4" fill={tone} />
              <path d="M66 96v30" stroke="white" opacity=".6" />
            </>
          ) : wand ? (
            <>
              <rect x="44" y="62" width="31" height="73" rx="5" />
              <rect x="51" y="51" width="17" height="11" rx="2" fill={tone} />
              <rect x="90" y="20" width="26" height="47" rx="4" fill={tone} />
              <path d="M103 67v54" strokeWidth="4" />
              <rect x="97" y="100" width="12" height="32" rx="6" fill={tone} />
            </>
          ) : pencil ? (
            <g transform="rotate(23 80 80)">
              <path d="M69 43 80 16l11 27Z" fill={tone} />
              <rect x="69" y="43" width="22" height="97" rx="2" />
              <rect x="69" y="112" width="22" height="28" rx="2" fill={tone} />
            </g>
          ) : jar ? (
            <>
              <rect x="34" y="76" width="92" height="59" rx="14" />
              <rect x="33" y="63" width="94" height="21" rx="6" fill={tone} />
              <path d="M43 89v26q0 9 9 10h50" fill="none" opacity=".35" />
            </>
          ) : category === '精华' || category === '眼部精华' ? (
            <>
              <path d="M71 48V25a9 9 0 0 1 18 0v23" />
              <rect x="63" y="40" width="34" height="20" rx="4" fill={tone} />
              <path d="M65 60h30v6q16 5 16 17v44q0 8-8 8H57q-8 0-8-8V83q0-12 16-17Z" />
              <path d="M57 87v31m13-71v7m7-7v7m7-7v7m7-7v7" opacity=".45" />
            </>
          ) : ['精华水', '卸妆油', '沐浴露', '身体乳', '喷雾', '化妆水'].includes(category) ? (
            <>
              <path d="M80 37V22h29" strokeWidth="5" fill="none" />
              <rect x="66" y="32" width="28" height="21" rx="3" fill={tone} />
              <rect x="53" y="53" width="54" height="82" rx="10" />
              <path d="M61 65v57" opacity=".45" />
            </>
          ) : (
            <>
              <path d="M45 28h70l-14 90H59Z" />
              <rect x="59" y="117" width="42" height="18" rx="3" fill={tone} />
              <path d="M47 35h66m-58 7 8 56" opacity=".45" />
            </>
          )}
          {!compact && !stick && !wand && !pencil && (
          <g transform={jar ? 'translate(80 108)' : category === '洁面' || category === '凝胶' ? 'translate(80 74)' : 'translate(80 97)'}>
            <path d="M0-11Q2-6 7 0A8 8 0 1 1-7 0Q-2-6 0-11Z" fill={tone} fillOpacity=".25" />
          </g>
          )}
        </svg>
      </div>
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
