/**
 * WikiPage controller.
 * 权限见 services/permissions.ts（管理员 / 分类维护者 / editPolicy=open 时的普通用户）。
 * 读：public 只见 published；管理员与维护者见全部（含草稿）。
 * 写：update 必须带 baseVersion（乐观锁），每次写入都留版本快照（services/revisions.ts）。
 * items 是有序 JSON 数组：[{type:'text',content}|{type:'block',blockId,note?}|{type:'channel',channelId,note?}]
 */
import { factories } from '@strapi/strapi';
import {
  fetchOpinions,
  isOpinionsItem,
  slotLimits,
  OPINION_PAGE_SIZE,
  type OpinionsItem,
} from '../services/opinions';
import { permsFor, canCreateUnder, canSeeDrafts, wouldCycle } from '../services/permissions';
import { writeRevision, listRevisions, getRevision } from '../services/revisions';
import { materializeTextItems, expandOwned, snapshotToEditable } from '../services/text-blocks';
import { getTemplate } from '../../../utils/templates';

const UID = 'api::wiki-page.wiki-page';

type WikiItem =
  // 文字段：写入时落地成 Block（见 services/text-blocks.ts）；blockId 表示修改本页已有的那段
  | { type: 'text'; content: unknown; blockId?: string }
  // own=true：本页自有的文字段（存成 Block）；否则是引用别处的 Block
  | { type: 'block'; blockId: string; note?: string; own?: boolean }
  | { type: 'channel'; channelId: string; note?: string }
  | OpinionsItem;

function isValidItems(items: unknown): items is WikiItem[] {
  if (!Array.isArray(items)) return false;
  return items.every((it: any) => {
    if (!it || typeof it !== 'object') return false;
    if (it.type === 'text')
      return it.content && typeof it.content === 'object' && (it.blockId === undefined || typeof it.blockId === 'string');
    if (it.type === 'block') return typeof it.blockId === 'string' && (it.own === undefined || typeof it.own === 'boolean');
    if (it.type === 'channel') return typeof it.channelId === 'string';
    if (it.type === 'opinions') return isOpinionsItem(it);
    return false;
  });
}

function isAdmin(ctx: any): boolean {
  return !!ctx.state.user?.isAdmin;
}

function toSlug(title: string): string {
  const ascii = title.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const suffix = Math.random().toString(36).slice(2, 8);
  return ascii ? `${ascii}-${suffix}` : `wiki-${suffix}`;
}

/** 按 slug 找页，并检查草稿可见性。找不到或无权看返回 null。 */
async function pageBySlug(strapi: any, ctx: any) {
  const slug = ctx.params.slug;
  if (!slug) return null;
  const page: any = await strapi.db.query(UID).findOne({
    where: { slug },
    select: ['documentId', 'slug', 'title', 'published', 'version', 'editPolicy', 'templateKey', 'templateCategory'],
    populate: { maintainers: { select: ['username'] } },
  });
  if (!page) return null;
  if (!page.published && !(await canSeeDrafts(strapi, ctx.state.user))) return null;
  return page;
}

export default factories.createCoreController('api::wiki-page.wiki-page', ({ strapi }) => ({
  /** GET /wiki-pages/tree —— 导航树扁平数组（前端组装层级） */
  async tree(ctx) {
    // 注意：本类型 draftAndPublish=false，status:'published' 不会过滤 published 字段，
    // 必须显式按字段过滤，否则草稿会出现在导航树里。
    const drafts = await canSeeDrafts(strapi, ctx.state.user);
    const pages = await strapi.documents('api::wiki-page.wiki-page').findMany({
      ...(drafts ? {} : { filters: { published: true } }),
      fields: ['title', 'slug', 'order', 'published'],
      populate: { parent: { fields: ['documentId'] } },
      sort: ['order:asc', 'title:asc'],
      limit: -1,
    });
    return {
      data: pages.map((p: any) => ({
        documentId: p.documentId,
        title: p.title,
        slug: p.slug,
        order: p.order,
        published: p.published,
        parentId: p.parent?.documentId ?? null,
      })),
    };
  },

  /**
   * GET /wiki-pages/:slug/opinions?slot=<index>&page=<n>
   * 取某个评价槽位的分页结果。首屏的 topN 条由页面渲染时一并取好，
   * 这个接口服务「展开更多」—— 槽位可能有几十条，没必要首屏全塞进 HTML。
   */
  async opinions(ctx) {
    const slug = ctx.params.slug;
    const slot = parseInt((ctx.query as any).slot ?? '', 10);
    const page = Math.max(1, parseInt((ctx.query as any).page ?? '1', 10) || 1);
    if (!slug || !Number.isInteger(slot) || slot < 0) {
      return ctx.badRequest('slug 与 slot 必填。');
    }

    const admin = isAdmin(ctx);
    const drafts = await canSeeDrafts(strapi, ctx.state.user);
    const pageDoc = await strapi.documents('api::wiki-page.wiki-page').findFirst({
      filters: { slug },
      fields: ['documentId', 'slug', 'items', 'published'],
    });
    if (!pageDoc) return ctx.notFound();
    // 草稿页的槽位不能被匿名用户当成数据接口来读
    if (!(pageDoc as any).published && !drafts) return ctx.notFound();

    const items = Array.isArray((pageDoc as any).items) ? (pageDoc as any).items : [];
    const item = items[slot];
    if (!isOpinionsItem(item)) return ctx.badRequest('该位置不是评价槽位。');

    const { blocks, total } = await fetchOpinions(strapi, item, {
      page,
      username: ctx.state.user?.username,
      isAdmin: admin,
    });

    return {
      data: blocks,
      meta: { pagination: { page, pageSize: OPINION_PAGE_SIZE, total }, ...slotLimits(item) },
    };
  },

  /**
   * GET /wiki-pages/:slug/backlinks?page=<n>
   * 「被 N 条内容引用」—— Wiki 作为权威锚点的价值体现。
   * wiki-ref 行是全反规范化的，这里零 join、零 populate。
   */
  async backlinks(ctx) {
    const slug = ctx.params.slug;
    if (!slug) return ctx.badRequest('slug 必填。');
    const page = Math.max(1, parseInt((ctx.query as any).page ?? '1', 10) || 1);
    const pageSize = 20;

    const where = { wikiSlug: slug };
    const total = await strapi.db.query('api::wiki-ref.wiki-ref').count({ where });
    const rows = await strapi.db.query('api::wiki-ref.wiki-ref').findMany({
      where,
      orderBy: { createdAt: 'desc' },
      offset: (page - 1) * pageSize,
      limit: pageSize,
      select: ['blockDocumentId', 'blockExcerpt', 'creatorName', 'createdAt'],
    });

    return { data: rows, meta: { pagination: { page, pageSize, total } } };
  },

  async find(ctx) {
    const drafts = await canSeeDrafts(strapi, ctx.state.user);
    if (!drafts) {
      const filters = { ...((ctx.query as any).filters ?? {}), published: true };
      ctx.query = { ...ctx.query, filters };
    }
    const res: any = await super.find(ctx);
    // 按 slug 取单页时（详情、编辑页）顺带返回当前用户的权限，前端据此显示「编辑」「历史」
    if (Array.isArray(res?.data) && res.data.length <= 3) {
      for (const d of res.data) d.viewerCan = await permsFor(strapi, ctx.state.user, d.documentId);
    }
    return res;
  },

  async findOne(ctx) {
    const response: any = await super.findOne(ctx);
    if (response?.data && !response.data.published && !(await canSeeDrafts(strapi, ctx.state.user))) {
      return ctx.notFound();
    }
    if (response?.data) response.data.viewerCan = await permsFor(strapi, ctx.state.user, response.data.documentId);
    return response;
  },

  async create(ctx) {
    const user = ctx.state.user;
    const { title, slug, order, intro, items, published, parent, summary } = ctx.request.body?.data ?? {};
    const parentId = typeof parent === 'string' && parent ? parent : null;
    if (!(await canCreateUnder(strapi, user, parentId))) {
      return ctx.forbidden('只有管理员或该分类的维护者可以新建页面。');
    }
    if (typeof title !== 'string' || !title.trim()) return ctx.badRequest('title 必填。');
    if (items !== undefined && !isValidItems(items)) return ctx.badRequest('items 结构非法。');

    const data = {
      title: title.trim(),
      slug: typeof slug === 'string' && slug ? slug : toSlug(title),
      order: typeof order === 'number' ? order : 0,
      intro: intro ?? null,
      items: [] as any[],
      published: !!published,
      curatorName: user.username,
      version: 1,
      ...(parentId ? { parent: parentId } : {}),
    };
    const created: any = await strapi.documents(UID).create({
      data,
      populate: { parent: { fields: ['documentId', 'title', 'slug'] } },
    });
    if (Array.isArray(items) && items.length) {
      data.items = await materializeTextItems(strapi, {
        pageDocumentId: created.documentId,
        templateKey: null,
        editor: user,
        items,
      });
      await strapi.db.query(UID).update({ where: { documentId: created.documentId }, data: { items: data.items } });
      created.items = data.items;
    }
    await writeRevision(strapi, {
      pageDocumentId: created.documentId,
      version: 1,
      action: 'create',
      title: data.title,
      intro: data.intro,
      items: await expandOwned(strapi, data.items),
      summary,
      editorId: user.id,
      editorName: user.username,
    });
    ctx.status = 201;
    return { data: created };
  },

  /**
   * PUT /wiki-pages/:id
   * body.data.baseVersion：编辑开始时看到的版本号。与当前版本不一致 → 409（别人刚改过）。
   * 版本号用条件更新原子递增，两个人同时保存只会有一个成功。
   */
  async update(ctx) {
    const user = ctx.state.user;
    const documentId = ctx.params.id;
    const body = ctx.request.body?.data ?? {};
    const { title, slug, order, intro, items, published, parent, summary, baseVersion, editPolicy, maintainers, templateKey, templateCategory } = body;

    const current: any = await strapi.db.query(UID).findOne({
      where: { documentId },
      select: ['documentId', 'title', 'intro', 'items', 'version', 'templateKey'],
      populate: { parent: { select: ['documentId'] } },
    });
    if (!current) return ctx.notFound();

    const can = await permsFor(strapi, user, documentId);
    const touchesContent = title !== undefined || intro !== undefined || items !== undefined;
    const touchesStructure = slug !== undefined || order !== undefined || published !== undefined || parent !== undefined;
    const touchesAdmin =
      editPolicy !== undefined || maintainers !== undefined || templateKey !== undefined || templateCategory !== undefined;
    if (touchesContent && !can.edit) return ctx.forbidden('你没有编辑这个页面的权限。');
    if (touchesStructure && !can.maintain) return ctx.forbidden('只有维护者可以调整页面位置和发布状态。');
    if (touchesAdmin && !can.admin) return ctx.forbidden('只有管理员可以设置维护者和编辑策略。');

    if (items !== undefined && !isValidItems(items)) return ctx.badRequest('items 结构非法。');
    if (editPolicy !== undefined && editPolicy !== 'open' && editPolicy !== 'maintainers') {
      return ctx.badRequest('editPolicy 只能是 open 或 maintainers。');
    }
    if (templateKey !== undefined && templateKey !== null && templateKey !== '' && !getTemplate(templateKey)) {
      return ctx.badRequest('未知的模板。');
    }

    const newParent = parent === undefined ? undefined : parent || null;
    if (typeof newParent === 'string') {
      if (newParent === documentId || (await wouldCycle(strapi, documentId, newParent))) {
        return ctx.badRequest('不能把页面移到它自己或它的子页面下面。');
      }
      if (!can.admin && !(await permsFor(strapi, user, newParent)).maintain) {
        return ctx.forbidden('只能移到你负责的分类下面。');
      }
    } else if (newParent === null && !can.admin && current.parent) {
      return ctx.forbidden('只有管理员可以把页面移到顶层。');
    }

    const curVersion = current.version ?? 0;
    // 管理员脚本可省略 baseVersion；网页端一律带上
    if (baseVersion === undefined && !can.admin) return ctx.badRequest('缺少 baseVersion。');
    const expected = baseVersion === undefined ? curVersion : Number(baseVersion);
    const bumped = await strapi.db
      .query(UID)
      .updateMany({ where: { documentId, version: expected }, data: { version: expected + 1 } });
    if (!bumped?.count) {
      ctx.status = 409;
      return { error: { status: 409, name: 'ConflictError', message: '这个页面刚被别人修改过。', details: { currentVersion: curVersion } } };
    }
    const nextVersion = expected + 1;

    const data: Record<string, unknown> = {};
    if (typeof title === 'string' && title.trim()) data.title = title.trim();
    if (typeof slug === 'string' && slug) data.slug = slug;
    if (typeof order === 'number') data.order = order;
    if (intro !== undefined) data.intro = intro;
    if (items !== undefined) {
      data.items = await materializeTextItems(strapi, {
        pageDocumentId: documentId,
        templateKey: current.templateKey,
        editor: user,
        items,
      });
    }
    if (published !== undefined) data.published = !!published;
    if (newParent !== undefined) data.parent = newParent;
    if (editPolicy !== undefined) data.editPolicy = editPolicy;
    // 认领模板：本页（及祖先页）的维护者可编辑该模板（及分类）下的单品
    if (templateKey !== undefined) data.templateKey = templateKey || null;
    if (templateCategory !== undefined) {
      const c = typeof templateCategory === 'string' ? templateCategory.split(/\s*[/›>]\s*/).filter(Boolean).join('/') : '';
      data.templateCategory = c ? c.slice(0, 300) : null;
    }
    if (Array.isArray(maintainers)) {
      const names = maintainers.filter((n: unknown) => typeof n === 'string' && n.trim()).map((n: string) => n.trim());
      const users = names.length
        ? await strapi.db.query('plugin::users-permissions.user').findMany({
            where: { username: { $in: names }, blocked: { $ne: true } },
            select: ['id', 'username'],
          })
        : [];
      const found = new Set((users as any[]).map((u) => u.username));
      const missing = names.filter((n: string) => !found.has(n));
      if (missing.length) {
        // 版本号已递增，回退它，避免留下一个没有快照的空版本
        await strapi.db.query(UID).updateMany({ where: { documentId, version: nextVersion }, data: { version: expected } });
        return ctx.badRequest(`找不到这些用户：${missing.join('、')}`);
      }
      data.maintainers = (users as any[]).map((u) => u.id);
    }

    const updated: any = await strapi.documents(UID).update({
      documentId,
      data,
      populate: { parent: { fields: ['documentId', 'title', 'slug'] } },
    });
    if (!updated) return ctx.notFound();

    await writeRevision(strapi, {
      pageDocumentId: documentId,
      version: nextVersion,
      action: 'update',
      title: updated.title,
      intro: updated.intro,
      items: await expandOwned(strapi, updated.items ?? []),
      summary,
      editorId: user.id,
      editorName: user.username,
    });
    return { data: updated };
  },

  async delete(ctx) {
    if (!isAdmin(ctx)) return ctx.forbidden('仅管理员可删除 Wiki 页。');
    const documentId = ctx.params.id;
    const page = await strapi.documents(UID).findOne({
      documentId,
      populate: { parent: { fields: ['documentId'] }, children: { fields: ['documentId'] } },
    });
    if (!page) return ctx.notFound();

    // 子页面上提到被删页的父级（避免孤立子树），再删本页。版本快照保留，便于追溯。
    const parentId = (page as any).parent?.documentId ?? null;
    for (const child of (page as any).children ?? []) {
      await strapi.documents(UID).update({
        documentId: child.documentId,
        data: { parent: parentId },
      });
    }
    await strapi.documents(UID).delete({ documentId });
    return { data: { documentId, deleted: true, reparentedChildren: (page as any).children?.length ?? 0 } };
  },

  /** GET /wiki-pages/:slug/revisions?page=N —— 版本列表（不含正文） */
  async revisions(ctx) {
    const page: any = await pageBySlug(strapi, ctx);
    if (!page) return ctx.notFound();
    const p = Math.max(1, parseInt((ctx.query as any).page ?? '1', 10) || 1);
    const pageSize = 30;
    const { total, rows } = await listRevisions(strapi, page.documentId, p, pageSize);
    return {
      data: rows,
      meta: {
        pagination: { page: p, pageSize, total },
        page: {
          documentId: page.documentId,
          slug: page.slug,
          title: page.title,
          version: page.version,
          editPolicy: page.editPolicy,
          templateKey: page.templateKey ?? null,
          templateCategory: page.templateCategory ?? null,
          maintainers: ((page.maintainers ?? []) as any[]).map((m) => m.username),
        },
        viewerCan: await permsFor(strapi, ctx.state.user, page.documentId),
      },
    };
  },

  /** GET /wiki-pages/:slug/revisions/:version —— 某版快照 + 上一版（用于对比） */
  async revision(ctx) {
    const page: any = await pageBySlug(strapi, ctx);
    if (!page) return ctx.notFound();
    const v = parseInt(ctx.params.version, 10);
    if (!Number.isInteger(v) || v < 1) return ctx.badRequest('version 非法。');
    const cur = await getRevision(strapi, page.documentId, v);
    if (!cur) return ctx.notFound();
    const prev = v > 1 ? await getRevision(strapi, page.documentId, v - 1) : null;
    return {
      data: { current: cur, previous: prev },
      meta: {
        page: { documentId: page.documentId, slug: page.slug, title: page.title, version: page.version },
        viewerCan: await permsFor(strapi, ctx.state.user, page.documentId),
      },
    };
  },

  /**
   * POST /wiki-pages/:slug/revert  body: { version, baseVersion }
   * 把某版快照写回为一个新版本（不删除任何历史）。同样走乐观锁。
   */
  async revert(ctx) {
    const user = ctx.state.user;
    const page: any = await pageBySlug(strapi, ctx);
    if (!page) return ctx.notFound();
    const can = await permsFor(strapi, user, page.documentId);
    if (!can.edit) return ctx.forbidden('你没有编辑这个页面的权限。');

    const { version, baseVersion } = ctx.request.body ?? {};
    const target = await getRevision(strapi, page.documentId, Number(version));
    if (!target) return ctx.notFound('找不到这个版本。');
    const expected = Number(baseVersion);
    if (!Number.isInteger(expected)) return ctx.badRequest('缺少 baseVersion。');

    const bumped = await strapi.db
      .query(UID)
      .updateMany({ where: { documentId: page.documentId, version: expected }, data: { version: expected + 1 } });
    if (!bumped?.count) {
      ctx.status = 409;
      return { error: { status: 409, name: 'ConflictError', message: '这个页面刚被别人修改过。', details: { currentVersion: page.version } } };
    }
    const t: any = target;
    const restoredItems = await materializeTextItems(strapi, {
      pageDocumentId: page.documentId,
      templateKey: page.templateKey,
      editor: user,
      items: snapshotToEditable(t.items ?? []),
    });
    await strapi.documents(UID).update({
      documentId: page.documentId,
      data: { title: t.title, intro: t.intro, items: restoredItems },
    });
    await writeRevision(strapi, {
      pageDocumentId: page.documentId,
      version: expected + 1,
      action: 'revert',
      title: t.title,
      intro: t.intro,
      items: await expandOwned(strapi, restoredItems),
      summary: `回滚到第 ${t.version} 版`,
      editorId: user.id,
      editorName: user.username,
      revertedFrom: t.version,
    });
    return { data: { slug: page.slug, version: expected + 1 } };
  },
}));
