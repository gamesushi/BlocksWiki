/**
 * Wiki 页里的文字段存成可复用的 Block。
 *
 * 页面上的文字段不再把正文存在 wiki_pages.items 里，而是各存成一个 Block（客观词条、锁定，
 * ownerWiki = 这个页面），items 里只放引用 { type:'block', blockId, own:true }。
 * 这样同一段文字可以被别的页面、别的 Block 嵌入或连进频道；在任何地方改它，所有引用处一起更新。
 *
 * 写入接口仍然接受 { type:'text', content, blockId? }：
 *   - 带 blockId 且这个 Block 归本页所有 → 内容有变化就更新这个 Block；
 *   - 否则新建一个 Block。
 * 版本快照（wiki_revisions）里，本页自有的文字段会把当时的正文一起存下（expandOwned），
 * 回滚时据此把文字写回对应的 Block，历史因此仍然完整。
 */
import type { Core } from '@strapi/strapi';
import { sectionForTemplate } from '../../../utils/sections';

const BLOCK = 'api::block.block';

type Item = Record<string, any>;
type Editor = { id?: number | null; username?: string | null } | null | undefined;

function sameJson(a: unknown, b: unknown) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function hasText(content: any): boolean {
  return Array.isArray(content?.blocks) && content.blocks.length > 0;
}

/** 把 items 里的文字段落地成 Block，返回只含引用的 items */
export async function materializeTextItems(
  strapi: Core.Strapi,
  opts: { pageDocumentId: string; templateKey?: string | null; editor: Editor; items: Item[] }
): Promise<Item[]> {
  const { pageDocumentId, editor } = opts;
  const section = sectionForTemplate(opts.templateKey);
  const out: Item[] = [];
  for (const it of opts.items) {
    if (it?.type !== 'text') {
      out.push(it);
      continue;
    }
    if (!hasText(it.content)) continue; // 空文字段直接丢掉

    if (typeof it.blockId === 'string' && it.blockId) {
      const own: any = await strapi.db.query(BLOCK).findOne({
        where: { documentId: it.blockId },
        select: ['documentId', 'ownerWiki', 'content'],
      });
      if (own && own.ownerWiki === pageDocumentId) {
        if (!sameJson(own.content, it.content)) {
          await strapi.documents(BLOCK).update({ documentId: own.documentId, data: { content: it.content } });
        }
        out.push({ type: 'block', blockId: own.documentId, own: true, ...(it.note ? { note: it.note } : {}) });
        continue;
      }
    }

    const created: any = await strapi.documents(BLOCK).create({
      data: {
        content: it.content,
        blockType: 'text',
        stance: 'objective', // 客观词条：不进信息流、锁定编辑（编辑权跟随所属 Wiki 页）
        ownerWiki: pageDocumentId,
        ...(section ? { section } : {}),
        ...(editor?.id ? { creator: editor.id } : {}),
        creatorName: editor?.username ?? null,
      },
    });
    out.push({ type: 'block', blockId: created.documentId, own: true, ...(it.note ? { note: it.note } : {}) });
  }
  return out;
}

/** 写版本快照前：给本页自有的文字段附上当时的正文 */
export async function expandOwned(strapi: Core.Strapi, items: Item[]): Promise<Item[]> {
  const ids = items.filter((i) => i?.type === 'block' && i.own && i.blockId).map((i) => i.blockId);
  if (ids.length === 0) return items;
  const rows: any[] = await strapi.db.query(BLOCK).findMany({
    where: { documentId: { $in: ids } },
    select: ['documentId', 'content'],
  });
  const byId = new Map(rows.map((r) => [r.documentId, r.content]));
  return items.map((i) => (i?.type === 'block' && i.own && byId.has(i.blockId) ? { ...i, content: byId.get(i.blockId) } : i));
}

/** 回滚用：快照里带正文的自有段落，转回"文字段"写法，交给 materializeTextItems 写回 */
export function snapshotToEditable(items: Item[]): Item[] {
  return (items ?? []).map((i) =>
    i?.type === 'block' && i.own && i.content
      ? { type: 'text', blockId: i.blockId, content: i.content, ...(i.note ? { note: i.note } : {}) }
      : i
  );
}

/** 一次性迁移：老页面 items 里的文字段（幂等：只处理还含 type:'text' 的页） */
export async function migrateWikiTextItems(strapi: Core.Strapi): Promise<number> {
  const pages: any[] = await strapi.db.query('api::wiki-page.wiki-page').findMany({
    select: ['documentId', 'items', 'curatorName', 'templateKey'],
  });
  let n = 0;
  for (const p of pages) {
    const items: Item[] = Array.isArray(p.items) ? p.items : [];
    if (!items.some((i) => i?.type === 'text')) continue;
    const curator: any = p.curatorName
      ? await strapi.db.query('plugin::users-permissions.user').findOne({ where: { username: p.curatorName }, select: ['id', 'username'] })
      : null;
    const next = await materializeTextItems(strapi, {
      pageDocumentId: p.documentId,
      templateKey: p.templateKey,
      editor: curator ?? { username: p.curatorName },
      items,
    });
    // 只改存储形态，不改内容：直接写库，不递增版本号
    await strapi.db.query('api::wiki-page.wiki-page').update({ where: { documentId: p.documentId }, data: { items: next } });
    n++;
  }
  return n;
}
