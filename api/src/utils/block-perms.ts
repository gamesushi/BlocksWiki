/**
 * Block 写权限，以及共管内容（模板单品、锁定词条）的版本历史。
 *
 * 权限：
 *   管理员                —— 一切。
 *   未锁定的 Block        —— 作者本人可编辑、删除。
 *   锁定的 Block（客观词条）—— 可由"认领了它所属模板/分类的 Wiki 页"的维护者编辑；删除仍只限管理员。
 *   Wiki 页自有的文字段（ownerWiki）—— 能编辑该 Wiki 页的人都能编辑。
 *     认领规则：wiki 页 templateKey = Block.templateKey，且 templateCategory 为空或是 Block 分类路径的前缀。
 *     维护者沿用 Wiki 的规则（本页或祖先页的 maintainers）。
 * 全部按用户 id 判断。
 */
import type { Core } from '@strapi/strapi';
import { permsFor } from '../api/wiki-page/services/permissions';
import { PATH_SEP } from './templates';

const REV = 'api::block-revision.block-revision';

export type BlockPerms = { edit: boolean; delete: boolean; admin: boolean };

type User = { id: number; isAdmin?: boolean; blocked?: boolean } | null | undefined;
type BlockLike = {
  ownerWiki?: string | null;
  locked?: boolean | null;
  creator?: { id: number } | null;
  templateKey?: string | null;
  facetCategory?: string | null;
};

function categoryCovers(claim: string | null | undefined, cat: string | null | undefined): boolean {
  if (!claim) return true;
  if (!cat) return false;
  return cat === claim || cat.startsWith(claim + PATH_SEP);
}

/** 用户是否维护着某个认领了该模板（及分类）的 Wiki 页 */
export async function maintainsTemplate(
  strapi: Core.Strapi,
  user: User,
  templateKey: string | null | undefined,
  facetCategory: string | null | undefined
): Promise<boolean> {
  if (!user || user.blocked || !templateKey) return false;
  const pages: any[] = await strapi.db.query('api::wiki-page.wiki-page').findMany({
    where: { templateKey },
    select: ['documentId', 'templateCategory'],
  });
  for (const p of pages) {
    if (!categoryCovers(p.templateCategory, facetCategory)) continue;
    if ((await permsFor(strapi, user, p.documentId)).maintain) return true;
  }
  return false;
}

export async function blockPerms(strapi: Core.Strapi, user: User, block: BlockLike): Promise<BlockPerms> {
  if (!user || user.blocked) return { edit: false, delete: false, admin: false };
  if (user.isAdmin) return { edit: true, delete: true, admin: true };
  if (!block.locked) {
    const own = block.creator?.id === user.id;
    return { edit: own, delete: own, admin: false };
  }
  // Wiki 页自有的文字段：能编辑那个 Wiki 页的人（维护者、开放编辑时的登录用户）就能编辑
  if (block.ownerWiki) {
    const p = await permsFor(strapi, user, block.ownerWiki);
    if (p.edit) return { edit: true, delete: false, admin: false };
  }
  const m = await maintainsTemplate(strapi, user, block.templateKey, block.facetCategory);
  return { edit: m, delete: false, admin: false };
}

/** 是否需要留版本（共管内容）：锁定的，或带模板的 */
export function isCoManaged(block: BlockLike): boolean {
  return !!block.locked || !!block.templateKey;
}

export async function writeBlockRevision(
  strapi: Core.Strapi,
  r: {
    blockDocumentId: string;
    version: number;
    action: 'baseline' | 'update' | 'revert';
    content: unknown;
    productAttrs: unknown;
    templateKey?: string | null;
    summary?: string | null;
    editorId?: number | null;
    editorName?: string | null;
    revertedFrom?: number | null;
  }
) {
  await strapi.db.query(REV).create({
    data: {
      ...r,
      summary: r.summary ? String(r.summary).slice(0, 200) : null,
      editorId: r.editorId ?? null,
      editorName: r.editorName ?? null,
      revertedFrom: r.revertedFrom ?? null,
    },
  });
}

/** 第一次编辑前给旧数据补一份原始版本（version 1），否则改坏了无处可退 */
export async function ensureBaseline(strapi: Core.Strapi, block: any) {
  const exists = await strapi.db.query(REV).count({ where: { blockDocumentId: block.documentId, version: 1 } });
  if (exists) return;
  await writeBlockRevision(strapi, {
    blockDocumentId: block.documentId,
    version: 1,
    action: 'baseline',
    content: block.content,
    productAttrs: block.productAttrs ?? null,
    templateKey: block.templateKey ?? null,
    editorName: block.creatorName ?? null,
  });
}

const LIST_FIELDS = ['version', 'action', 'summary', 'editorName', 'revertedFrom', 'createdAt'];

export async function listBlockRevisions(strapi: Core.Strapi, blockDocumentId: string, page: number, pageSize: number) {
  const where = { blockDocumentId };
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

export async function getBlockRevision(strapi: Core.Strapi, blockDocumentId: string, version: number) {
  return strapi.db.query(REV).findOne({
    where: { blockDocumentId, version },
    select: [...LIST_FIELDS, 'content', 'productAttrs', 'templateKey'],
  });
}
