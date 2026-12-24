/**
 * Block controller
 * 覆盖 create：creator 一律由服务端注入（绝不信任前端传入的作者字段），
 * content 必须是 Editor.js OutputData 形状的 JSON。
 */
import { factories } from '@strapi/strapi';
import { getTemplate, sanitizeAttrs } from '../../../utils/templates';
import { isSection } from '../../../utils/sections';
import {
  blockPerms,
  isCoManaged,
  ensureBaseline,
  writeBlockRevision,
  listBlockRevisions,
  getBlockRevision,
} from '../../../utils/block-perms';

const BLOCK_UID = 'api::block.block';
const PERM_FIELDS = ['documentId', 'locked', 'templateKey', 'facetCategory', 'ownerWiki'];

/**
 * 乐观锁：把 revision 从 expected 原子地加 1。从未编辑过的行 revision 为空，视同 1。
 * 返回新版本号；被别人抢先改过返回 null。
 */
async function bumpRevision(strapi: any, documentId: string, expected: number): Promise<number | null> {
  const where =
    expected === 1
      ? { documentId, $or: [{ revision: 1 }, { revision: null }] }
      : { documentId, revision: expected };
  const res = await strapi.db.query(BLOCK_UID).updateMany({ where, data: { revision: expected + 1 } });
  return res?.count ? expected + 1 : null;
}

function conflict(ctx: any, current: number) {
  ctx.status = 409;
  return {
    error: { status: 409, name: 'ConflictError', message: '这条内容刚被别人修改过。', details: { currentRevision: current } },
  };
}

type EditorJsBlock = { id?: string; type: string; data: Record<string, any> };
type EditorJsOutput = { time?: number; version?: string; blocks: EditorJsBlock[] };

function isEditorJsOutput(value: unknown): value is EditorJsOutput {
  if (!value || typeof value !== 'object') return false;
  const blocks = (value as EditorJsOutput).blocks;
  return (
    Array.isArray(blocks) &&
    blocks.every(
      (b) => b && typeof b === 'object' && typeof b.type === 'string' && typeof b.data === 'object'
    )
  );
}

/**
 * 来源溯源：把任意前端传入的 sourceUrl 收敛成安全的 http(s) URL（或 null）。
 * 过滤 javascript: 等危险协议、超长与非法串——即便前端被绕过也不会落脏数据。
 */
function sanitizeSourceUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** 题图 URL：只收 http(s)；空串表示清空（回落到正文首图或自动题图）。undefined 表示不改。 */
function sanitizeCoverUrl(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === '' || value === null) return '';
  return sanitizeSourceUrl(value);
}

/**
 * 标签：前端传 tag 的 documentId（字符串），导入脚本传数字 id，两种都接受，统一解析成数字 id。
 * 只挂接已存在的 tag，不在这里新建。
 */
async function resolveTagIds(strapi: any, tags: unknown): Promise<number[] | undefined> {
  if (!Array.isArray(tags)) return undefined;
  const nums = tags.filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  const docIds = tags.filter((t): t is string => typeof t === 'string' && !!t).slice(0, 50);
  if (docIds.length) {
    const rows = await strapi.db.query('api::tag.tag').findMany({
      where: { documentId: { $in: docIds } },
      select: ['id'],
    });
    nums.push(...(rows as any[]).map((r) => r.id));
  }
  return [...new Set(nums)].slice(0, 50);
}

/**
 * 模板属性：有 templateKey 时按模板严格校验；
 * 旧调用（导入脚本，只传 productAttrs）仅管理员可用，原样写入并按美妆处理。
 */
function prepareTemplateAttrs(
  ctx: any,
  templateKey: unknown,
  productAttrs: unknown,
  existing?: Record<string, unknown> | null
): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
  if (templateKey === undefined && productAttrs === undefined) return { ok: true, data: {} };
  if (templateKey === null) return { ok: true, data: { templateKey: null, productAttrs: null } };
  if (templateKey === undefined) {
    if (!ctx.state.user?.isAdmin) return { ok: false, error: '缺少 templateKey。' };
    if (!productAttrs || typeof productAttrs !== 'object' || Array.isArray(productAttrs)) {
      return { ok: false, error: 'productAttrs 必须是对象。' };
    }
    return { ok: true, data: { templateKey: 'beauty', productAttrs } };
  }
  const tpl = getTemplate(templateKey);
  if (!tpl || !tpl.enabled) return { ok: false, error: '未知或未启用的模板。' };
  const r = sanitizeAttrs(tpl, productAttrs, existing);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, data: { templateKey: tpl.key, productAttrs: r.attrs } };
}

/**
 * 客观词条（stance=objective）默认不出现在任何列表里。
 *
 * 过滤放在这里而不是各个调用方，是刻意的：信息流有三个入口，将来还会有更多列表页，
 * 靠每个调用方"记得"加过滤，漏一个客观内容就漏进流里了。默认安全 > 逐处设防。
 * Wiki 页、详情页这些确实要取客观内容的地方，显式传 filters[stance] 即可覆盖默认。
 */
function callerSpecifiedStance(ctx: any): boolean {
  return (ctx.query as any)?.filters?.stance !== undefined;
}

export default factories.createCoreController('api::block.block', ({ strapi }) => ({
  /**
   * 列表：被审核下架的 Block 对普通用户隐藏（管理员仍可见，便于复核）；
   * 客观词条默认排除（调用方显式指定 stance 时尊重调用方）。
   */
  async find(ctx) {
    const isAdmin = ctx.state.user?.isAdmin;
    const filters: Record<string, unknown> = { ...(ctx.query as any).filters };
    if (!isAdmin) filters.hidden = { $ne: true };
    if (!callerSpecifiedStance(ctx)) filters.stance = { $ne: 'objective' };
    ctx.query = { ...ctx.query, filters };
    return super.find(ctx);
  },

  /** 详情：被下架 Block 对普通用户返回 404 */
  async findOne(ctx) {
    const res = await super.findOne(ctx);
    const data = (res as any)?.data;
    if (data && data.hidden && !ctx.state.user?.isAdmin) {
      return ctx.notFound('内容已被下架');
    }
    if (data?.documentId) {
      // 当前访问者的权限：前端据此决定是否显示编辑、历史、回滚入口
      const row: any = await strapi.db.query(BLOCK_UID).findOne({
        where: { documentId: data.documentId },
        select: [...PERM_FIELDS, 'revision'],
        populate: { creator: { select: ['id'] } },
      });
      if (row) {
        data.viewerCan = await blockPerms(strapi, ctx.state.user, row);
        data.revision = row.revision ?? 1;
        data.coManaged = isCoManaged(row);
      }
    }
    return res;
  },

  async create(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能发布 Block。');

    const { content, blockType, sourceUrl, productAttrs, templateKey, tags, coverImageUrl, section } =
      ctx.request.body?.data ?? {};
    if (section !== undefined && section !== null && !isSection(section)) return ctx.badRequest('未知的板块。');
    if (!isEditorJsOutput(content)) {
      return ctx.badRequest('content 必须是 Editor.js OutputData JSON（{ blocks: [...] }）。');
    }
    if (content.blocks.length === 0) {
      return ctx.badRequest('不能发布空 Block。');
    }
    // 来源溯源：仅接受 http(s) 的 sourceUrl，非法则丢弃（不报错，保持创建成功）
    const safeSourceUrl = sanitizeSourceUrl(sourceUrl);

    const tplData = prepareTemplateAttrs(ctx, templateKey, productAttrs);
    if (!tplData.ok) return ctx.badRequest(tplData.error);
    const safeTags = await resolveTagIds(strapi, tags);
    const safeCover = sanitizeCoverUrl(coverImageUrl);

    const created = await strapi.documents('api::block.block').create({
      data: {
        content,
        blockType: blockType ?? 'text',
        creator: user.id, // excerpt / coverImageUrl 由 lifecycle 反规范化生成
        // 反规范化：匿名访客读详情页时 user 关系会被 sanitize 掉
        creatorName: user.username,
        ...(safeSourceUrl ? { sourceUrl: safeSourceUrl } : {}),
        // 板块：带模板时由 lifecycle 按模板覆盖；普通心得用发布时选的
        ...(isSection(section) ? { section } : {}),
        ...tplData.data,
        ...(safeCover ? { coverImageUrl: safeCover } : {}),
        ...(safeTags && safeTags.length ? { tags: safeTags } : {}),
      },
      populate: { creator: { fields: ['id', 'username'] } },
    });

    ctx.status = 201;
    return { data: created };
  },

  /** 编辑 Block：仅作者本人（锁定的仅管理员）。可改 content、题图、标签、模板属性；
   *  creator/creatorName 不可变。excerpt / searchText / 筛选列由 beforeUpdate lifecycle 重算。 */
  async update(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能编辑 Block。');

    const documentId = ctx.params.id;
    const { content, blockType, tags, coverImageUrl, templateKey, productAttrs, baseRevision, summary, section } =
      ctx.request.body?.data ?? {};
    if (section !== undefined && section !== null && !isSection(section)) return ctx.badRequest('未知的板块。');
    if (!isEditorJsOutput(content)) {
      return ctx.badRequest('content 必须是 Editor.js OutputData JSON（{ blocks: [...] }）。');
    }
    if (content.blocks.length === 0) {
      return ctx.badRequest('不能保存空 Block。');
    }

    const block: any = await strapi.db.query(BLOCK_UID).findOne({
      where: { documentId },
      select: [...PERM_FIELDS, 'productAttrs', 'content', 'creatorName', 'revision'],
      populate: { creator: { select: ['id'] } },
    });
    if (!block) return ctx.notFound();
    const can = await blockPerms(strapi, user, block);
    if (!can.edit) {
      return ctx.forbidden(
        block.locked ? '该内容由 Wiki 维护，只有管理员和该分类的维护者可以编辑。' : '只能编辑自己发布的 Block。'
      );
    }
    // 维护者不能把单品改成别的类型，也不能去掉类型（结构由管理员决定）
    if (!can.admin && block.locked && templateKey !== undefined && templateKey !== block.templateKey) {
      return ctx.forbidden('只有管理员可以更改内容类型。');
    }

    const tplData = prepareTemplateAttrs(ctx, templateKey, productAttrs, block.productAttrs);
    if (!tplData.ok) return ctx.badRequest(tplData.error);
    const safeTags = await resolveTagIds(strapi, tags);
    const safeCover = sanitizeCoverUrl(coverImageUrl);

    // 共管内容：带版本号保存，留快照
    const coManaged = isCoManaged(block);
    let nextRevision: number | null = null;
    if (coManaged) {
      const current = block.revision ?? 1;
      if (baseRevision === undefined && !can.admin) return ctx.badRequest('缺少 baseRevision。');
      const expected = baseRevision === undefined ? current : Number(baseRevision);
      await ensureBaseline(strapi, block);
      nextRevision = await bumpRevision(strapi, documentId, expected);
      if (nextRevision === null) return conflict(ctx, current);
    }

    const updated = await strapi.documents('api::block.block').update({
      documentId,
      data: {
        content,
        ...(blockType ? { blockType } : {}),
        ...(section !== undefined && !block.templateKey ? { section: section || null } : {}),
        ...tplData.data,
        ...(safeCover !== undefined && safeCover !== null ? { coverImageUrl: safeCover } : {}),
        ...(safeTags !== undefined ? { tags: safeTags } : {}),
      },
      populate: { creator: { fields: ['id', 'username'] } },
    });
    if (coManaged && nextRevision !== null) {
      await writeBlockRevision(strapi, {
        blockDocumentId: documentId,
        version: nextRevision,
        action: 'update',
        content: (updated as any).content,
        productAttrs: (updated as any).productAttrs ?? null,
        templateKey: (updated as any).templateKey ?? null,
        summary,
        editorId: user.id,
        editorName: user.username,
      });
    }
    return { data: updated };
  },

  /**
   * GET /blocks/:id/usages —— 这个 Block 被用在哪里（改一处，这些地方一起更新）。
   * Wiki 页：items 里引用了它（按 JSON 文本匹配，Wiki 页数量小）；
   * 其他 Block：正文链接或嵌入了它（block→block 边）；频道：被连结进的频道。
   * 私密频道与草稿 Wiki 页只计数、不列出标题。
   */
  async usages(ctx) {
    const documentId = ctx.params.id;
    if (!/^[A-Za-z0-9]+$/.test(documentId ?? '')) return ctx.badRequest();
    const exists = await strapi.db.query(BLOCK_UID).count({ where: { documentId } });
    if (!exists) return ctx.notFound();

    const knex = strapi.db.connection;
    const needle = `%"blockId":"${documentId}"%`;
    const wikiRows: any[] = await knex('wiki_pages').select('slug', 'title', 'published').where('items', 'like', needle);
    const refRows: any[] = await knex.raw(
      `SELECT b.document_id AS id, b.excerpt AS excerpt
         FROM connections c
         JOIN connections_target_block_lnk t ON t.connection_id = c.id
         JOIN blocks tb ON tb.id = t.block_id
         JOIN connections_block_lnk s ON s.connection_id = c.id
         JOIN blocks b ON b.id = s.block_id
        WHERE tb.document_id = ? AND c.pair_key LIKE 'blk:%'`,
      [documentId]
    );
    const chanRows: any[] = await knex.raw(
      `SELECT ch.slug AS slug, ch.title AS title, ch.visibility AS visibility
         FROM connections c
         JOIN connections_block_lnk s ON s.connection_id = c.id
         JOIN blocks b ON b.id = s.block_id
         JOIN connections_channel_lnk l ON l.connection_id = c.id
         JOIN channels ch ON ch.id = l.channel_id
        WHERE b.document_id = ?`,
      [documentId]
    );
    const wiki = wikiRows.filter((w) => w.published).map((w) => ({ slug: w.slug, title: w.title }));
    const channels = chanRows.filter((c) => c.visibility !== 'private').map((c) => ({ slug: c.slug, title: c.title }));
    const blocks = refRows.map((r) => ({ documentId: r.id, excerpt: r.excerpt }));
    return {
      data: {
        total: wikiRows.length + chanRows.length + refRows.length,
        wiki,
        blocks,
        channels,
        hidden: wikiRows.length - wiki.length + (chanRows.length - channels.length),
      },
    };
  },

  /** GET /blocks/:id/revisions?page=N —— 共管内容的版本列表 */
  async revisions(ctx) {
    const documentId = ctx.params.id;
    const row: any = await strapi.db.query(BLOCK_UID).findOne({
      where: { documentId },
      select: [...PERM_FIELDS, 'hidden', 'revision', 'excerpt'],
      populate: { creator: { select: ['id'] } },
    });
    if (!row || (row.hidden && !ctx.state.user?.isAdmin)) return ctx.notFound();
    const page = Math.max(1, parseInt((ctx.query as any).page ?? '1', 10) || 1);
    const pageSize = 30;
    const { total, rows } = await listBlockRevisions(strapi, documentId, page, pageSize);
    return {
      data: rows,
      meta: {
        pagination: { page, pageSize, total },
        block: { documentId, excerpt: row.excerpt, revision: row.revision ?? 1 },
        viewerCan: await blockPerms(strapi, ctx.state.user, row),
      },
    };
  },

  /** GET /blocks/:id/revisions/:version —— 某版快照 + 上一版 */
  async revisionDetail(ctx) {
    const documentId = ctx.params.id;
    const v = parseInt(ctx.params.version, 10);
    if (!Number.isInteger(v) || v < 1) return ctx.badRequest('version 非法。');
    const row: any = await strapi.db.query(BLOCK_UID).findOne({
      where: { documentId },
      select: [...PERM_FIELDS, 'hidden', 'revision', 'excerpt'],
      populate: { creator: { select: ['id'] } },
    });
    if (!row || (row.hidden && !ctx.state.user?.isAdmin)) return ctx.notFound();
    const cur = await getBlockRevision(strapi, documentId, v);
    if (!cur) return ctx.notFound();
    const prev = v > 1 ? await getBlockRevision(strapi, documentId, v - 1) : null;
    return {
      data: { current: cur, previous: prev },
      meta: {
        block: { documentId, excerpt: row.excerpt, revision: row.revision ?? 1 },
        viewerCan: await blockPerms(strapi, ctx.state.user, row),
      },
    };
  },

  /** POST /blocks/:id/revert  body: { version, baseRevision } —— 把某版写回为新的一版 */
  async revert(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    const documentId = ctx.params.id;
    const row: any = await strapi.db.query(BLOCK_UID).findOne({
      where: { documentId },
      select: [...PERM_FIELDS, 'revision'],
      populate: { creator: { select: ['id'] } },
    });
    if (!row) return ctx.notFound();
    if (!(await blockPerms(strapi, user, row)).edit) return ctx.forbidden('你没有编辑这条内容的权限。');

    const { version, baseRevision } = ctx.request.body ?? {};
    const target: any = await getBlockRevision(strapi, documentId, Number(version));
    if (!target) return ctx.notFound('找不到这个版本。');
    const expected = Number(baseRevision);
    if (!Number.isInteger(expected)) return ctx.badRequest('缺少 baseRevision。');
    const next = await bumpRevision(strapi, documentId, expected);
    if (next === null) return conflict(ctx, row.revision ?? 1);

    await strapi.documents(BLOCK_UID).update({
      documentId,
      data: {
        content: target.content,
        productAttrs: target.productAttrs ?? null,
        templateKey: target.templateKey ?? null,
      },
    });
    await writeBlockRevision(strapi, {
      blockDocumentId: documentId,
      version: next,
      action: 'revert',
      content: target.content,
      productAttrs: target.productAttrs ?? null,
      templateKey: target.templateKey ?? null,
      summary: `回滚到第 ${target.version} 版`,
      editorId: user.id,
      editorName: user.username,
      revertedFrom: target.version,
    });
    return { data: { documentId, revision: next } };
  },


  /** 编辑 Block 描述：独立于正文，仅作者本人。空字符串等价清空描述。 */
  async updateDescription(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能编辑描述。');

    const documentId = ctx.params.id;
    const { description } = ctx.request.body?.data ?? {};
    if (typeof description !== 'string') {
      return ctx.badRequest('description 必须是字符串。');
    }
    if (description.length > 2000) {
      return ctx.badRequest('描述过长（上限 2000 字）。');
    }

    const block: any = await strapi.db.query(BLOCK_UID).findOne({
      where: { documentId },
      select: [...PERM_FIELDS],
      populate: { creator: { select: ['id'] } },
    });
    if (!block) return ctx.notFound();
    if (!(await blockPerms(strapi, user, block)).edit) {
      return ctx.forbidden(
        block.locked ? '该内容由 Wiki 维护，只有管理员和该分类的维护者可以编辑。' : '只能编辑自己发布的 Block。'
      );
    }

    const updated = await strapi.documents('api::block.block').update({
      documentId,
      data: { description: description.trim() },
      fields: ['documentId', 'description'],
    });
    return { data: updated };
  },

  /** 删除 Block：仅作者本人；先删它的所有边（不留幽灵边），再删本体 */
  async delete(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();

    const documentId = ctx.params.id;
    const block: any = await strapi.db.query(BLOCK_UID).findOne({
      where: { documentId },
      select: [...PERM_FIELDS],
      populate: { creator: { select: ['id'] } },
    });
    if (!block) return ctx.notFound();
    if (!(await blockPerms(strapi, user, block)).delete) {
      return ctx.forbidden(block.locked ? '该内容由 Wiki 维护，仅管理员可删除。' : '只能删除自己发布的 Block。');
    }

    const connections = await strapi.documents('api::connection.connection').findMany({
      filters: { block: { documentId } },
      populate: { channel: { fields: ['documentId', 'connectionCount'] } },
      limit: -1,
    });
    for (const conn of connections) {
      // 递减被挂载频道的计数缓存，再删边
      if (conn.channel) {
        await strapi.documents('api::channel.channel').update({
          documentId: conn.channel.documentId,
          data: { connectionCount: Math.max(0, (conn.channel.connectionCount ?? 1) - 1) },
        });
      }
      await strapi.documents('api::connection.connection').delete({
        documentId: conn.documentId,
      });
    }

    const comments = await strapi.documents('api::comment.comment').findMany({
      filters: { block: { documentId } },
      fields: ['documentId'],
      limit: -1,
    });
    for (const c of comments) {
      await strapi.documents('api::comment.comment').delete({ documentId: c.documentId });
    }

    await strapi.documents('api::block.block').delete({ documentId });
    return {
      data: {
        documentId,
        deleted: true,
        removedConnections: connections.length,
        removedComments: comments.length,
      },
    };
  },

  /**
   * POST /blocks/:id/stance { stance: 'objective' | 'subjective' } —— 仅管理员。
   *
   * 提升为客观 = 这条内容成为 Wiki 词条的一部分：退出信息流、锁定编辑。
   * 降回主观 = 重新变成普通社区内容：回到信息流、作者恢复编辑权。
   * locked 由 lifecycle 跟随 stance 自动同步，这里不手动传。
   */
  async setStance(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    if (!user.isAdmin) return ctx.forbidden('仅管理员可调整内容立场。');

    const documentId = ctx.params.id;
    const { stance } = ctx.request.body ?? {};
    if (stance !== 'objective' && stance !== 'subjective') {
      return ctx.badRequest('stance 必须是 objective 或 subjective。');
    }

    const block = await strapi.documents('api::block.block').findOne({
      documentId,
      fields: ['documentId', 'stance'],
    });
    if (!block) return ctx.notFound();
    if ((block as any).stance === stance) {
      return { data: { documentId, stance, locked: stance === 'objective', changed: false } };
    }

    const updated = await strapi.documents('api::block.block').update({
      documentId,
      data: { stance },
      fields: ['documentId', 'stance', 'locked'],
    });
    return {
      data: {
        documentId,
        stance: (updated as any).stance,
        locked: (updated as any).locked,
        changed: true,
      },
    };
  },
}));
