/**
 * WikiPage controller.
 * 写操作（create/update/delete）仅管理员（ctx.state.user.isAdmin）。
 * 读：public 只见 published；管理员见全部（含草稿）。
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

type WikiItem =
  | { type: 'text'; content: unknown }
  | { type: 'block'; blockId: string; note?: string }
  | { type: 'channel'; channelId: string; note?: string }
  | OpinionsItem;

function isValidItems(items: unknown): items is WikiItem[] {
  if (!Array.isArray(items)) return false;
  return items.every((it: any) => {
    if (!it || typeof it !== 'object') return false;
    if (it.type === 'text') return it.content && typeof it.content === 'object';
    if (it.type === 'block') return typeof it.blockId === 'string';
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

export default factories.createCoreController('api::wiki-page.wiki-page', ({ strapi }) => ({
  /** GET /wiki-pages/tree —— 导航树扁平数组（前端组装层级） */
  async tree(ctx) {
    const admin = isAdmin(ctx);
    const pages = await strapi.documents('api::wiki-page.wiki-page').findMany({
      ...(admin ? {} : { status: 'published' }),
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
    const pageDoc = await strapi.documents('api::wiki-page.wiki-page').findFirst({
      filters: { slug },
      fields: ['documentId', 'slug', 'items', 'published'],
    });
    if (!pageDoc) return ctx.notFound();
    // 草稿页的槽位不能被匿名用户当成数据接口来读
    if (!(pageDoc as any).published && !admin) return ctx.notFound();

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
    if (!isAdmin(ctx)) {
      // 强制只返回 published 版本（Strapi v5 用 status 参数，而非 filters.published）
      ctx.query = { ...ctx.query, status: 'published' };
    }
    return super.find(ctx);
  },

  async findOne(ctx) {
    const response = await super.findOne(ctx);
    if (response?.data && !response.data.published && !isAdmin(ctx)) {
      return ctx.notFound();
    }
    return response;
  },

  async create(ctx) {
    if (!isAdmin(ctx)) return ctx.forbidden('仅管理员可编排 Wiki。');
    const { title, slug, order, intro, items, published, parent } = ctx.request.body?.data ?? {};
    if (typeof title !== 'string' || !title.trim()) return ctx.badRequest('title 必填。');
    if (items !== undefined && !isValidItems(items)) return ctx.badRequest('items 结构非法。');

    const created = await strapi.documents('api::wiki-page.wiki-page').create({
      data: {
        title: title.trim(),
        slug: typeof slug === 'string' && slug ? slug : toSlug(title),
        order: typeof order === 'number' ? order : 0,
        intro: intro ?? null,
        items: Array.isArray(items) ? items : [],
        published: !!published,
        curatorName: ctx.state.user.username,
        ...(typeof parent === 'string' && parent ? { parent } : {}),
      },
      populate: { parent: { fields: ['documentId', 'title', 'slug'] } },
    });
    ctx.status = 201;
    return { data: created };
  },

  async update(ctx) {
    if (!isAdmin(ctx)) return ctx.forbidden('仅管理员可编排 Wiki。');
    const documentId = ctx.params.id;
    const { title, slug, order, intro, items, published, parent } = ctx.request.body?.data ?? {};
    if (items !== undefined && !isValidItems(items)) return ctx.badRequest('items 结构非法。');
    if (typeof parent === 'string' && parent === documentId) {
      return ctx.badRequest('页面不能作为自己的父级。');
    }

    const data: Record<string, unknown> = {};
    if (typeof title === 'string' && title.trim()) data.title = title.trim();
    if (typeof slug === 'string' && slug) data.slug = slug;
    if (typeof order === 'number') data.order = order;
    if (intro !== undefined) data.intro = intro;
    if (items !== undefined) data.items = items;
    if (published !== undefined) data.published = !!published;
    if (parent !== undefined) data.parent = parent || null;

    const updated = await strapi.documents('api::wiki-page.wiki-page').update({
      documentId,
      data,
      populate: { parent: { fields: ['documentId', 'title', 'slug'] } },
    });
    if (!updated) return ctx.notFound();
    return { data: updated };
  },

  async delete(ctx) {
    if (!isAdmin(ctx)) return ctx.forbidden('仅管理员可编排 Wiki。');
    const documentId = ctx.params.id;
    const page = await strapi.documents('api::wiki-page.wiki-page').findOne({
      documentId,
      populate: { parent: { fields: ['documentId'] }, children: { fields: ['documentId'] } },
    });
    if (!page) return ctx.notFound();

    // 子页面上提到被删页的父级（避免孤立子树），再删本页
    const parentId = (page as any).parent?.documentId ?? null;
    for (const child of (page as any).children ?? []) {
      await strapi.documents('api::wiki-page.wiki-page').update({
        documentId: child.documentId,
        data: { parent: parentId },
      });
    }
    await strapi.documents('api::wiki-page.wiki-page').delete({ documentId });
    return { data: { documentId, deleted: true, reparentedChildren: (page as any).children?.length ?? 0 } };
  },
}));
