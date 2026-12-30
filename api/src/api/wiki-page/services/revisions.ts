/**
 * Wiki 版本历史。每次创建、编辑、回滚各写一行完整快照（标题、导语、items），只增不改。
 * 快照比差量简单可靠：Wiki 页体量小（几 KB），回滚就是把某版快照原样写回。
 */
import type { Core } from '@strapi/strapi';

const REV = 'api::wiki-revision.wiki-revision';

export type RevisionAction = 'create' | 'update' | 'revert' | 'baseline';

export async function writeRevision(
  strapi: Core.Strapi,
  r: {
    pageDocumentId: string;
    version: number;
    action: RevisionAction;
    title: string;
    intro: unknown;
    items: unknown;
    summary?: string | null;
    editorId?: number | null;
    editorName?: string | null;
    revertedFrom?: number | null;
  }
) {
  await strapi.db.query(REV).create({
    data: {
      pageDocumentId: r.pageDocumentId,
      version: r.version,
      action: r.action,
      title: r.title,
      intro: r.intro ?? null,
      items: r.items ?? [],
      summary: r.summary ? String(r.summary).slice(0, 200) : null,
      editorId: r.editorId ?? null,
      editorName: r.editorName ?? null,
      revertedFrom: r.revertedFrom ?? null,
    },
  });
}

const LIST_FIELDS = ['version', 'action', 'title', 'summary', 'editorName', 'revertedFrom', 'createdAt'];

export async function listRevisions(strapi: Core.Strapi, pageDocumentId: string, page: number, pageSize: number) {
  const where = { pageDocumentId };
  const [total, rows] = await Promise.all([
    strapi.db.query(REV).count({ where }),
    strapi.db.query(REV).findMany({
      where,
      orderBy: { version: 'desc' },
      offset: (page - 1) * pageSize,
      limit: pageSize,
      select: LIST_FIELDS,
    }),
  ]);
  return { total, rows };
}

export async function getRevision(strapi: Core.Strapi, pageDocumentId: string, version: number) {
  return strapi.db.query(REV).findOne({
    where: { pageDocumentId, version },
    select: [...LIST_FIELDS, 'intro', 'items'],
  });
}

/**
 * 旧页面补一个基线版本（version 0 → 1），否则第一次编辑之前的内容无处可回滚。
 * 幂等：只处理 version 为 0 或空的页。
 */
export async function backfillBaselines(strapi: Core.Strapi): Promise<number> {
  const pages: any[] = await strapi.db.query('api::wiki-page.wiki-page').findMany({
    where: { $or: [{ version: 0 }, { version: null }] },
    select: ['documentId', 'title', 'intro', 'items', 'curatorName'],
  });
  for (const p of pages) {
    const res = await strapi.db
      .query('api::wiki-page.wiki-page')
      .updateMany({ where: { documentId: p.documentId, $or: [{ version: 0 }, { version: null }] }, data: { version: 1 } });
    if (!res?.count) continue;
    await writeRevision(strapi, {
      pageDocumentId: p.documentId,
      version: 1,
      action: 'baseline',
      title: p.title,
      intro: p.intro,
      items: p.items,
      editorName: p.curatorName ?? null,
    });
  }
  return pages.length;
}
