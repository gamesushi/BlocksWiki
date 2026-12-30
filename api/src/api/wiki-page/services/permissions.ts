/**
 * Wiki 编辑权限。三级：
 *   管理员      —— 一切操作，含删除、设维护者、改编辑策略。
 *   维护者      —— 某页或其任一祖先页的 maintainers 里有他：可改内容、结构（父级/排序/发布），
 *                  可在自己负责的分类下新建子页。适合"菜谱""旅游"这类分类的负责人。
 *   普通登录用户 —— 只有当本页 editPolicy=open 时可改内容（标题、导语、items）。
 * 所有判断都按用户 id，不按用户名（用户名可能被注销后重新注册）。
 */
import type { Core } from '@strapi/strapi';

const UID = 'api::wiki-page.wiki-page';
const MAX_DEPTH = 20;

export type WikiPerms = {
  /** 可改标题、导语、items，可回滚 */
  edit: boolean;
  /** 可改父级、排序、发布状态，可在其下新建子页 */
  maintain: boolean;
  /** 可删除、设维护者、改编辑策略 */
  admin: boolean;
};

type User = { id: number; isAdmin?: boolean; blocked?: boolean } | null | undefined;

type ChainNode = { documentId: string; editPolicy?: string; maintainerIds: number[] };

/** 从某页往上走到根，返回整条祖先链（含自身，自身在第 0 位）。 */
export async function ancestorChain(strapi: Core.Strapi, documentId: string): Promise<ChainNode[]> {
  const chain: ChainNode[] = [];
  const seen = new Set<string>();
  let cur: string | null = documentId;
  while (cur && !seen.has(cur) && chain.length < MAX_DEPTH) {
    seen.add(cur);
    const row: any = await strapi.db.query(UID).findOne({
      where: { documentId: cur },
      select: ['documentId', 'editPolicy'],
      populate: { parent: { select: ['documentId'] }, maintainers: { select: ['id'] } },
    });
    if (!row) break;
    chain.push({
      documentId: row.documentId,
      editPolicy: row.editPolicy,
      maintainerIds: ((row.maintainers ?? []) as any[]).map((m) => m.id),
    });
    cur = row.parent?.documentId ?? null;
  }
  return chain;
}

export async function permsFor(strapi: Core.Strapi, user: User, documentId: string): Promise<WikiPerms> {
  if (!user || user.blocked) return { edit: false, maintain: false, admin: false };
  if (user.isAdmin) return { edit: true, maintain: true, admin: true };
  const chain = await ancestorChain(strapi, documentId);
  if (chain.length === 0) return { edit: false, maintain: false, admin: false };
  const maintain = chain.some((n) => n.maintainerIds.includes(user.id));
  const open = (chain[0].editPolicy ?? 'maintainers') === 'open';
  return { edit: maintain || open, maintain, admin: false };
}

/** 新建页：管理员任意位置；维护者只能建在自己负责的分类之下。 */
export async function canCreateUnder(strapi: Core.Strapi, user: User, parentId: string | null): Promise<boolean> {
  if (!user || user.blocked) return false;
  if (user.isAdmin) return true;
  if (!parentId) return false;
  return (await permsFor(strapi, user, parentId)).maintain;
}

/** 草稿可见：管理员或任意一页的维护者。 */
export async function canSeeDrafts(strapi: Core.Strapi, user: User): Promise<boolean> {
  if (!user || user.blocked) return false;
  if (user.isAdmin) return true;
  const n = await strapi.db.query(UID).count({ where: { maintainers: { id: user.id } } });
  return n > 0;
}

/** 把 page 挂到 newParent 下会不会成环（newParent 是 page 自己或其后代）。 */
export async function wouldCycle(strapi: Core.Strapi, documentId: string, newParent: string): Promise<boolean> {
  const chain = await ancestorChain(strapi, newParent);
  return chain.some((n) => n.documentId === documentId);
}
