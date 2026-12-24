/** Feed / 搜索 / 用户页共用的 Block 网格查询字段（保持一致，防止某页漏字段） */
export const BLOCK_GRID_FIELDS = [
  'excerpt',
  'coverImageUrl',
  'blockType',
  'connectionCount',
  'commentCount',
  'creatorName',
  'sourceUrl',
  // 模板单品（美妆）：卡片上显示品牌、评分、末级分类；普通 Block 这三列为空
  'facetBrand',
  'facetScore',
  'facetCategory',
  'templateKey',
  'section',
] as const;

export const FEED_PAGE_SIZE = 24;

export function blockGridFieldParams(qs: URLSearchParams) {
  BLOCK_GRID_FIELDS.forEach((f, i) => qs.set(`fields[${i}]`, f));
  return qs;
}

/**
 * 显式要求「主观 + 客观都要」。
 *
 * 后端 `block.find` 默认排除客观词条（信息流有多个入口，靠每处记得加过滤迟早漏一个），
 * 只在调用方显式指定 stance 时才让路。**凡是刻意要展示客观词条的地方都必须调这个** ——
 * Wiki 页解析引用、全文搜索、用户主页。漏调的表现是内容静默消失
 * （Wiki 页会渲染成「引用的 Block 已被移除」占位），构建和 TS 都不会报错。
 */
export function includeAllStances(qs: URLSearchParams) {
  qs.set('filters[stance][$in][0]', 'subjective');
  qs.set('filters[stance][$in][1]', 'objective');
  return qs;
}
