/**
 * Block lifecycles
 * 写入时把 Editor.js JSON 反规范化成 excerpt / coverImageUrl / searchText 平面字段。
 * 目的：网格渲染零 JSON 解析（盲点审计 #2），全文搜索走 $containsi 无需外部引擎。
 *
 * 另：block→block 内链协调（reconcileBlockLinks）也在此挂接 —— 任何写入都触发，
 * 保证正文里的 /block/<id> 超链接与 Connection 边、反链计数始终一致（避免手搓 HTML 的同步漂移）。
 */
import { deriveFacets, getTemplate, templateTitle } from '../../../../utils/templates';
import { sectionForTemplate } from '../../../../utils/sections';
import { deriveBlockFields } from '../../../../utils/derive-block-fields';
import { reconcileBlockLinks, cleanupBlockConnections } from '../../../../utils/reconcile-block-links';
import { scheduleTagCountRefresh } from '../../../../utils/tag-counts';
import { reconcileWikiRefs, cleanupWikiRefs } from '../../../../utils/reconcile-wiki-refs';

/**
 * 把 tag 名拼进 searchText（反规范化，便于全文检索按标签命中）。
 * 模块级辅助函数（非 lifecycle 事件），仅在正文或标签变更后调用。
 * 仅当 searchText 实际变化才回写，避免无意义的级联更新。
 */
/** 把 productAttrs 摊平成可搜索文本（品牌/系列/分类/标签/地区都进全文检索） */
function productAttrsSearchText(productAttrs: any): string {
  if (!productAttrs || typeof productAttrs !== 'object') return '';
  const parts: string[] = [];
  for (const k of ['brand', 'line', 'series', 'region', 'name']) {
    if (typeof productAttrs[k] === 'string' && productAttrs[k]) parts.push(productAttrs[k]);
  }
  if (Array.isArray(productAttrs.categoryPath)) parts.push(productAttrs.categoryPath.join(' '));
  if (Array.isArray(productAttrs.tags)) parts.push(productAttrs.tags.join(' '));
  if (Array.isArray(productAttrs.ingredients)) parts.push(productAttrs.ingredients.join(' '));
  if (Array.isArray(productAttrs.categoryTagIds)) parts.push(productAttrs.categoryTagIds.join(' '));
  return parts.filter(Boolean).join(' ');
}

async function refreshTagSearchText(strapi: any, documentId: string) {
  const block = await strapi.documents('api::block.block').findOne({
    documentId,
    populate: { tags: { fields: ['name'] } },
  });
  if (!block) return;
  const base = deriveBlockFields(block.content ?? {}).searchText;
  const tagNames = (block.tags ?? []).map((t: any) => t.name).join(' ');
  const productText = productAttrsSearchText(block.productAttrs);
  const searchText = [base, tagNames, productText].filter(Boolean).join(' ').slice(0, 5000);
  if (searchText !== block.searchText) {
    await strapi.documents('api::block.block').update({
      documentId,
      data: { searchText },
    });
  }
}

/**
 * 立场决定锁定状态：客观词条一律锁编辑，降回主观时自动解锁。
 * 放在 lifecycle 而不是控制器里，是为了不依赖任何调用方"记得"一起传 locked ——
 * 后台管理面板、脚本、未来的新接口改 stance 时都会自动带上正确的 locked。
 */
/**
 * 模板属性变化时重算筛选列（facetCategory / facetBrand / facetRegion / facetScore）。
 * 没带 templateKey 的旧调用（导入脚本）默认按美妆处理。
 */
function syncFacets(data: any) {
  if (!data || !('productAttrs' in data)) return;
  if (!data.productAttrs) {
    Object.assign(data, { facetCategory: null, facetBrand: null, facetRegion: null, facetScore: null });
    return;
  }
  if (!data.templateKey) data.templateKey = 'beauty';
  const tpl = getTemplate(data.templateKey);
  Object.assign(data, deriveFacets(tpl, data.productAttrs));
  // 板块由模板决定（美妆单品 → beauty，菜谱 → food，地点 → travel）
  const section = sectionForTemplate(data.templateKey);
  if (section) data.section = section;
  // 摘要用模板标题（菜名、地名……），否则卡片会显示正文第一行
  const title = templateTitle(tpl, data.productAttrs);
  if (title) data.excerpt = title;
}

function syncLockedWithStance(data: any) {
  if (!data || !('stance' in data)) return;
  if (data.stance === 'objective') data.locked = true;
  else if (data.stance === 'subjective') data.locked = false;
}

export default {
  beforeCreate(event: any) {
    const { data } = event.params;
    if (data?.content) {
      const derived: any = deriveBlockFields(data.content);
      if (typeof data.coverImageUrl === 'string' && data.coverImageUrl) delete derived.coverImageUrl;
      Object.assign(data, derived);
    }
    syncLockedWithStance(data);
    syncFacets(data); // 放在正文派生之后：模板标题优先于正文第一行
  },
  beforeUpdate(event: any) {
    const { data } = event.params;
    syncLockedWithStance(data);
    if (data?.content) {
      const derived = deriveBlockFields(data.content);
      // 保留 productAttrs 在搜索语料中（产品型 block 编辑正文时不丢结构化检索）
      if (data.productAttrs && typeof data.productAttrs === 'object') {
        const pt = productAttrsSearchText(data.productAttrs);
        if (pt) derived.searchText = [derived.searchText, pt].filter(Boolean).join(' ').slice(0, 5000);
      }
      // 用户显式填了题图 URL 时以用户的为准，不被正文首图覆盖
      if (typeof data.coverImageUrl === 'string' && data.coverImageUrl) delete (derived as any).coverImageUrl;
      Object.assign(data, derived);
    }
    syncFacets(data); // 放在正文派生之后：模板标题优先于正文第一行
  },
  /**
   * 新建后协调 block→block 内链：扫描正文 /block/<id>，upsert targetBlock 边 + 反链计数。
   */
  async afterCreate(event: any) {
    const strapi = (global as any).strapi;
    const block = event.result;
    if (block?.documentId && block.content) {
      await reconcileBlockLinks(strapi, { documentId: block.documentId, content: block.content });
      await reconcileWikiRefs(strapi, { documentId: block.documentId, content: block.content });
      await refreshTagSearchText(strapi, block.documentId);
    }
    if (event.params?.data?.tags) scheduleTagCountRefresh(strapi);
  },
  /**
   * 仅当正文变更时才重新协调内链（计数类自更新不含 content，靠此守卫避免级联触发）。
   * tags 字段变更时同步刷新 searchText（含标签名），便于按标签检索。
   */
  async afterUpdate(event: any) {
    const strapi = (global as any).strapi;
    const data = event.params?.data;
    if (data && 'content' in data && event.result?.documentId) {
      await reconcileBlockLinks(strapi, { documentId: event.result.documentId, content: data.content });
      await reconcileWikiRefs(strapi, { documentId: event.result.documentId, content: data.content });
    }
    if (data && 'tags' in data && event.result?.documentId) {
      await refreshTagSearchText(strapi, event.result.documentId);
      scheduleTagCountRefresh(strapi);
    }
  },
  /**
   * Block 删除后清理悬挂的 Connection 边（Strapi 只清 link 表，不删 Connection 行，
   * 会留下 block 为 null 的“幽灵边”——见盲点审计 #3）。
   * Reaction 同理：关系表被清空后行仍在，靠反规范化的 blockDocumentId 定点删除。
   */
  async afterDelete(event: any) {
    const strapi = (global as any).strapi;
    const deletedId = event.result?.documentId;
    if (deletedId) {
      // 清理以本 block 为源或目标的边（含 block→block 与 block→channel），并回收反链计数
      await cleanupBlockConnections(strapi, deletedId);
      await strapi.db
        .query('api::reaction.reaction')
        .deleteMany({ where: { blockDocumentId: deletedId } });
      await cleanupWikiRefs(strapi, deletedId);
      // 这个 block 身上的标签少了一个挂载点
      scheduleTagCountRefresh(strapi);
    }
    // 只清「内容两侧都空」的幽灵边：block 与 contentChannel 皆 null。
    // 频道块的边 block 为 null 但 contentChannel 有值，是合法边，不能误删。
    const orphans = await strapi.db.query('api::connection.connection').findMany({
      where: { $and: [{ block: null }, { contentChannel: null }] },
      select: ['id'],
    });
    if (orphans.length > 0) {
      await strapi.db.query('api::connection.connection').deleteMany({
        where: { id: { $in: orphans.map((o: any) => o.id) } },
      });
    }
  },
};
