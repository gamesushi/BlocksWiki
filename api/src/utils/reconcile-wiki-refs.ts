/**
 * Block → Wiki 页引用（反链索引）的提取与协调。
 *
 * 与 reconcile-block-links 同一套思路：block 保存时扫描正文里的 `/wiki/<slug>` 超链接，
 * upsert 成 wiki-ref 行；正文里消失的链接对应的行被删掉。
 *
 * 为什么不复用 Connection 表：Connection 是「块与频道的图」，它的每个字段都为那张图服务
 * （position、pairKey 语义、私密频道过滤、拖拽排序）。塞一个指向 Wiki 页的边进去，
 * 会让所有读 Connection 的地方都要多一个「这条边是不是 wiki 边」的判断。
 * 单独一张全反规范化的小表，查询是一条带索引的 where，读的地方零 join。
 *
 * 幂等：pairKey = `${blockDocumentId}:${wikiSlug}`，唯一索引兜底并发。
 */
import type { Core } from '@strapi/strapi';

const HREF_RE = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi;
// slug 允许中文（tag/wiki slug 都兼容中文），到 ? # 或引号为止
const WIKI_SLUG_RE = /\/wiki\/([^/?#"'\s]+)/i;

function extractFromHtml(html: unknown): string[] {
  if (typeof html !== 'string' || !html) return [];
  const slugs: string[] = [];
  let m: RegExpExecArray | null;
  HREF_RE.lastIndex = 0;
  while ((m = HREF_RE.exec(html))) {
    const mm = m[1].match(WIKI_SLUG_RE);
    if (mm) {
      // 正文里可能是百分号编码的（中文 slug 就是），统一解回原文再存
      let slug = mm[1];
      try {
        slug = decodeURIComponent(slug);
      } catch {
        /* 本来就是原文，保持原样 */
      }
      // /wiki 与 /wiki/new 不是词条页
      if (slug && slug !== 'new') slugs.push(slug);
    }
  }
  return slugs;
}

/** 遍历 Editor.js 内容里所有含文字的块，抽出全部 wiki slug（去重保序） */
export function extractWikiLinks(content: any): string[] {
  const blocks: any[] = content?.blocks ?? [];
  const slugs: string[] = [];
  for (const b of blocks) {
    switch (b?.type) {
      case 'paragraph':
      case 'header':
      case 'quote':
        slugs.push(...extractFromHtml(b.data?.text));
        break;
      case 'list':
        for (const item of b.data?.items ?? []) {
          slugs.push(...extractFromHtml(typeof item === 'string' ? item : item?.content));
        }
        break;
      case 'image':
        slugs.push(...extractFromHtml(b.data?.caption));
        break;
      default:
        break;
    }
  }
  return Array.from(new Set(slugs));
}

/**
 * 协调某 block 正文里的 Wiki 引用。
 * 只为**存在的** Wiki 页建行 —— 指向不存在页面的链接不该在别处显示成反链。
 */
export async function reconcileWikiRefs(
  strapi: Core.Strapi,
  block: { documentId: string; content?: any }
): Promise<void> {
  const selfId = block.documentId;

  try {
    const wanted = extractWikiLinks(block.content);

    // 目标页必须存在
    const validSlugs = new Set<string>();
    if (wanted.length > 0) {
      const pages: any[] = await strapi.documents('api::wiki-page.wiki-page').findMany({
        filters: { slug: { $in: wanted } },
        fields: ['slug'],
        limit: -1,
      });
      for (const p of pages) validSlugs.add(p.slug);
    }

    const existing: any[] = await strapi.db.query('api::wiki-ref.wiki-ref').findMany({
      where: { blockDocumentId: selfId },
      select: ['id', 'wikiSlug'],
    });
    const existingSlugs = new Map<string, number>(existing.map((r) => [r.wikiSlug, r.id]));

    // 有引用才去取 block 的展示字段（反规范化写进行里）
    let excerpt = '';
    let creatorName = '';
    if (validSlugs.size > 0) {
      const b: any = await strapi.documents('api::block.block').findOne({
        documentId: selfId,
        fields: ['excerpt', 'creatorName'],
      });
      excerpt = b?.excerpt ?? '';
      creatorName = b?.creatorName ?? '';
    }

    // 新增
    for (const slug of validSlugs) {
      if (existingSlugs.has(slug)) continue;
      try {
        await strapi.documents('api::wiki-ref.wiki-ref').create({
          data: {
            wikiSlug: slug,
            blockDocumentId: selfId,
            blockExcerpt: excerpt.slice(0, 240),
            creatorName,
            pairKey: `${selfId}:${slug}`,
          },
        });
      } catch (err: any) {
        // 唯一索引并发兜底：已经有了就当成功
        if (!String(err?.message).includes('unique') && err?.code !== '23505') throw err;
      }
    }

    // 删除正文里已消失的
    const stale = existing.filter((r) => !validSlugs.has(r.wikiSlug)).map((r) => r.id);
    if (stale.length > 0) {
      await strapi.db.query('api::wiki-ref.wiki-ref').deleteMany({ where: { id: { $in: stale } } });
    }
  } catch (err: any) {
    // 反链索引是派生数据，坏了不该阻断 block 保存
    strapi.log.warn(`[wikiRefs] 协调失败 ${selfId}：${err?.message}`);
  }
}

/** Block 删除后清掉它的所有 Wiki 引用行 */
export async function cleanupWikiRefs(strapi: Core.Strapi, deletedId: string): Promise<void> {
  try {
    await strapi.db.query('api::wiki-ref.wiki-ref').deleteMany({
      where: { blockDocumentId: deletedId },
    });
  } catch (err: any) {
    strapi.log.warn(`[wikiRefs] 清理失败 ${deletedId}：${err?.message}`);
  }
}
