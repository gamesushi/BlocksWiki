import type { Core } from '@strapi/strapi';
import { deriveBlockFields } from './utils/derive-block-fields';
import { reconcileBlockLinks } from './utils/reconcile-block-links';
import { recomputeAllRankScores } from './utils/rank-score';
import { backfillBaselines } from './api/wiki-page/services/revisions';
import { migrateWikiTextItems } from './api/wiki-page/services/text-blocks';

/**
 * 启动时幂等种子化 users-permissions 角色权限，免去在管理后台手动勾选。
 * Public：只读浏览；Authenticated：发布 Block、建 Channel、connect/disconnect、上传图片。
 * 注意：connection 的核心 create/update/delete 故意不授予任何角色。
 */
const READ_ACTIONS = [
  'api::block.block.find',
  'api::block.block.findOne',
  'api::channel.channel.find',
  'api::channel.channel.findOne',
  'api::connection.connection.find',
  'api::connection.connection.findOne',
  'api::comment.comment.find',
  'api::comment.comment.findOne',
  'api::wiki-page.wiki-page.find',
  'api::wiki-page.wiki-page.findOne',
  'api::wiki-page.wiki-page.tree',
  'api::wiki-page.wiki-page.opinions',
  'api::wiki-page.wiki-page.backlinks',
  // 版本历史公开可读（与页面本身同一可见性规则）
  'api::wiki-page.wiki-page.revisions',
  'api::wiki-page.wiki-page.revision',
  // 标签：公开可读，任意登录用户可创建（全局 folksonomy）
  'api::tag.tag.find',
  'api::tag.tag.findOne',
  'api::tag.tag.trending',
  // 公开档案：用户名 + followerCount 等非私密字段（password 等 schema 标记 private，不返回）
  'plugin::users-permissions.user.find',
  // 关注/粉丝列表：个人页本来就公开，列表同样公开可读
  'api::follow.follow.list',
  // 共管内容（单品、词条）的版本历史公开可读
  'api::block.block.revisions',
  'api::block.block.revisionDetail',
  'api::block.block.usages',
  // 分类模板定义与筛选项计数
  'api::template.template.list',
  'api::template.template.facets',
];

const GRANTS: Record<string, string[]> = {
  public: READ_ACTIONS,
  authenticated: [
    ...READ_ACTIONS,
    'api::block.block.create',
    'api::block.block.update',
    'api::block.block.updateDescription',
    'api::block.block.delete',
    'api::block.block.revert',
    // 立场切换：路由对登录用户开放，controller 内校验 isAdmin（与 wiki 写操作同款）
    'api::block.block.setStance',
    'api::comment.comment.create',
    'api::comment.comment.delete',
    'api::channel.channel.create',
    'api::channel.channel.update',
    'api::channel.channel.delete',
    'api::channel.channel.manageCollaborator',
    'api::connection.connection.connect',
    'api::connection.connection.connectChannel',
    'api::connection.connection.disconnect',
    'api::connection.connection.reorder',
    'api::follow.follow.followUser',
    // 退出登录：撤销服务端会话（不授权的话前端只能删本地 cookie，refresh token 还活 14 天）
    'plugin::users-permissions.auth.logout',
    // 拉黑 / 取消拉黑 + 我的屏蔽名单
    'api::user-block.user-block.toggle',
    'api::user-block.user-block.mine',
    'api::follow.follow.followChannel',
    'api::notification.notification.find',
    'api::notification.notification.unreadCount',
    'api::notification.notification.markRead',
    // 私信 DM（仅自定义 action；conversation/message 经 document service 直接读写，不经 RBAC 路由）
    'api::dm.dm.start',
    'api::dm.dm.conversations',
    'api::dm.dm.thread',
    'api::dm.dm.send',
    'api::dm.dm.unreadCount',
    // For You 推荐流
    'api::feed.feed.forYou',
    // 点赞 / 收藏（reaction 核心 CRUD 故意不授权，只能经 toggle 维护计数）
    'api::reaction.reaction.toggle',
    'api::reaction.reaction.mine',
    'api::reaction.reaction.myList',
    // 个人资料（头像 / 简介），controller 内只允许改本人
    'api::profile.profile.updateMe',
    'api::profile.profile.updateEmail',
    'api::profile.profile.deleteMe',
    // 推荐关注
    'api::recommend.recommend.get',
    // 举报（submit 任意登录用户；list/resolve 在 controller 内校验 isAdmin）
    'api::report.report.submit',
    'api::report.report.list',
    'api::report.report.resolve',
    // wiki 写操作对所有登录用户开放路由，controller 内再校验 isAdmin
    'api::wiki-page.wiki-page.create',
    'api::wiki-page.wiki-page.update',
    'api::wiki-page.wiki-page.delete',
    'api::wiki-page.wiki-page.revert',
    // 标签创建（全局共享，登录即可；更新/删除不授权，保持标签稳定）
    'api::tag.tag.create',
    'plugin::upload.content-api.upload',
  ],
};

/** 前端地址：重置密码邮件里的链接要落到前端页面，不是落到 Strapi 自己 */
const FRONTEND_URL = process.env.FRONTEND_URL ?? 'http://localhost:3000';

/**
 * 管理员用户名（逗号分隔）；bootstrap 时提升为 isAdmin。
 * 不设置就不提升任何人：开放注册下，写死的默认名会被任何人抢注成管理员。
 */
const ADMIN_USERNAMES = (process.env.BLOCKWIKI_ADMINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * 图查询关键索引。放在 bootstrap 而非 database/migrations 的原因（实测踩坑）：
 * Strapi 在首次启动时先执行 migrations、后同步 content-type 表结构，
 * 迁移里的 hasTable() 全部 false、静默跳过，且迁移被记录为已执行不再重跑。
 * bootstrap 在 schema 同步之后运行，配合 IF NOT EXISTS 天然幂等。
 * 注：*_lnk 关系表的 fk/uq 索引由 Strapi v5 自动创建，无需重复建。
 */
const INDEX_STATEMENTS = [
  // pairKey 唯一索引 = 并发重复 connect 的数据库级兜底（schema 的 unique: true 对后加列不生效）
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_conn_pair_key ON connections (pair_key)',
  // Channel 页排序热路径
  'CREATE INDEX IF NOT EXISTS idx_conn_position ON connections (position)',
  'CREATE INDEX IF NOT EXISTS idx_conn_created_at ON connections (created_at)',
  // 热门 Block 排序
  'CREATE INDEX IF NOT EXISTS idx_block_conn_count ON blocks (connection_count)',
  // 探索页：公开频道按活跃度/规模排序
  'CREATE INDEX IF NOT EXISTS idx_channel_conn_count ON channels (connection_count)',
  // Block 详情页评论列表
  'CREATE INDEX IF NOT EXISTS idx_comment_block ON comments_block_lnk (block_id)',
  // 私信：会话按参与者对唯一；收件箱按最近消息排序；消息按会话 + 收件人未读过滤
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_conv_pair_key ON conversations (pair_key)',
  'CREATE INDEX IF NOT EXISTS idx_conv_last_msg ON conversations (last_message_at)',
  // messages 与 conversations 是关系表 messages_conversation_lnk，其 conversation_id 索引由 Strapi 自动建
  'CREATE INDEX IF NOT EXISTS idx_msg_recipient_read ON messages (recipient_id, read)',
  // 审核队列按状态过滤
  'CREATE INDEX IF NOT EXISTS idx_report_status ON reports (status)',
  // 互动：pairKey 唯一 = 并发重复点赞的数据库级兜底（schema unique 对后加列不生效）
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_reaction_pair_key ON reactions (pair_key)',
  // 「我赞过 / 我收藏的」列表：按用户 + 类型过滤后按时间倒序
  'CREATE INDEX IF NOT EXISTS idx_reaction_user_kind ON reactions (user_id, kind)',
  // 信息流首屏批量回填我的互动状态：按 block 反查
  'CREATE INDEX IF NOT EXISTS idx_reaction_block_doc ON reactions (block_document_id)',
  // 热门话题榜
  'CREATE INDEX IF NOT EXISTS idx_tag_block_count ON tags (block_count)',
  // 拉黑：pairKey 唯一兜底并发；按 blocker 取我的屏蔽名单
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_user_block_pair ON user_blocks (pair_key)',
  'CREATE INDEX IF NOT EXISTS idx_user_block_blocker ON user_blocks (blocker_id)',
  // Wiki 反链：按页 slug 取、按 block 清理
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_wiki_ref_pair ON wiki_refs (pair_key)',
  'CREATE INDEX IF NOT EXISTS idx_wiki_ref_slug ON wiki_refs (wiki_slug)',
  'CREATE INDEX IF NOT EXISTS idx_wiki_ref_block ON wiki_refs (block_document_id)',
  // Wiki 主观评价槽位热路径：某类别内「主观 + 按分倒序」
  'CREATE INDEX IF NOT EXISTS idx_block_rank ON blocks (stance, rank_score DESC)',
  // 信息流默认过滤 stance=objective
  'CREATE INDEX IF NOT EXISTS idx_block_stance_created ON blocks (stance, created_at DESC)',
  // 分类模板浏览页：按模板 + 分类前缀 / 品牌 / 地区筛选，按评分排序
  // 三个覆盖索引：分面聚合按任意一个维度筛选、按另一个维度 GROUP BY 都不必回表。
  // 实测 11 万行下所有组合 ≤ 0.12s（单列索引时最慢 0.9s）。hidden 放在末尾供过滤。
  'DROP INDEX IF EXISTS idx_block_tpl_cat',
  'DROP INDEX IF EXISTS idx_block_tpl_brand',
  'DROP INDEX IF EXISTS idx_block_tpl_region',
  'DROP INDEX IF EXISTS idx_block_tpl_cat_h',
  'DROP INDEX IF EXISTS idx_block_tpl_brand_h',
  'DROP INDEX IF EXISTS idx_block_tpl_region_h',
  'CREATE INDEX IF NOT EXISTS idx_block_tpl_cbr ON blocks (template_key, facet_category, facet_brand, facet_region, hidden)',
  'CREATE INDEX IF NOT EXISTS idx_block_tpl_rbc ON blocks (template_key, facet_region, facet_brand, facet_category, hidden)',
  'CREATE INDEX IF NOT EXISTS idx_block_tpl_brc ON blocks (template_key, facet_brand, facet_region, facet_category, hidden)',
  // 共管内容版本：按 block 取列表、按版本取快照；按模板找认领它的 Wiki 页
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_block_rev_ver ON block_revisions (block_document_id, version)',
  'CREATE INDEX IF NOT EXISTS idx_wiki_tpl ON wiki_pages (template_key)',
  // 板块信息流：按板块取最新
  'CREATE INDEX IF NOT EXISTS idx_block_section_created ON blocks (section, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_block_tpl_score ON blocks (template_key, facet_score DESC)',
  // 更新查询规划器的统计信息（只分析需要的表，开销很小），否则多个索引并存时可能选错
  'PRAGMA optimize',
];

/**
 * 模板筛选列一次性回填：只处理有 productAttrs 但还没有 templateKey 的旧行（导入的美妆单品）。
 * 新写入由 block lifecycle 维护。分类路径段间用 '/'，段内的 '/' 换成全角，和 deriveFacets 一致。
 */
const FACET_BACKFILL = [
  // 板块随模板：老数据补上（只补空的）
  `UPDATE blocks SET section = 'beauty' WHERE template_key = 'beauty' AND section IS NULL`,
  `UPDATE blocks SET section = 'food' WHERE template_key = 'recipe' AND section IS NULL`,
  `UPDATE blocks SET section = 'travel' WHERE template_key = 'travel' AND section IS NULL`,
  `UPDATE blocks SET
     template_key = 'beauty',
     facet_brand = NULLIF(TRIM(json_extract(product_attrs, '$.brand')), ''),
     facet_region = NULLIF(TRIM(json_extract(product_attrs, '$.region')), ''),
     facet_score = CASE
       WHEN json_extract(product_attrs, '$.rating') IS NOT NULL AND json_extract(product_attrs, '$.bestRating') > 0
       THEN MIN(1.0, MAX(0.0, CAST(json_extract(product_attrs, '$.rating') AS REAL) / json_extract(product_attrs, '$.bestRating')))
       ELSE NULL END,
     facet_category = (
       SELECT group_concat(seg, '/') FROM (
         SELECT REPLACE(TRIM(value), '/', '／') AS seg FROM json_each(blocks.product_attrs, '$.categoryPath')
         WHERE TRIM(value) <> '' ORDER BY key
       )
     )
   WHERE product_attrs IS NOT NULL AND json_valid(product_attrs) AND template_key IS NULL`,
];

/**
 * 计数缓存幂等回填：以 *_lnk 关系表为准重算 connectionCount。
 * 每次启动执行 —— 同时修复幽灵边清理等场景造成的计数漂移（全表一条 SQL，毫秒级）。
 */
const COUNTER_BACKFILL = [
  `UPDATE blocks SET connection_count =
     (SELECT COUNT(*) FROM connections_block_lnk l WHERE l.block_id = blocks.id)`,
  `UPDATE channels SET connection_count =
     (SELECT COUNT(*) FROM connections_channel_lnk l WHERE l.channel_id = channels.id)`,
  `UPDATE blocks SET comment_count =
     (SELECT COUNT(*) FROM comments_block_lnk l WHERE l.block_id = blocks.id)`,
  // 互动计数以 reaction 行为准。这里刻意不做全表 UPDATE —— blocks 有十万量级，
  // 而绝大多数从未被互动过，用 WHERE 把写入限制在「有互动」或「计数非零」的行上。
  `UPDATE blocks SET like_count =
     (SELECT COUNT(*) FROM reactions r WHERE r.block_document_id = blocks.document_id AND r.kind = 'like')
   WHERE like_count > 0
      OR document_id IN (SELECT block_document_id FROM reactions WHERE kind = 'like')`,
  `UPDATE blocks SET save_count =
     (SELECT COUNT(*) FROM reactions r WHERE r.block_document_id = blocks.document_id AND r.kind = 'save')
   WHERE save_count > 0
      OR document_id IN (SELECT block_document_id FROM reactions WHERE kind = 'save')`,
  // 话题榜计数以 block↔tag 关系表为准（tags 量级小，全表重算无压力）
  `UPDATE tags SET block_count =
     (SELECT COUNT(*) FROM blocks_tags_lnk l WHERE l.tag_id = tags.id)`,
  // 立场回填：历史内容一律是社区内容。这里刻意只写默认值、不做任何"猜测式提升" ——
  // 误标成 objective 会让信息流瞬间空掉，提升一律是后续的显式管理员动作。
  `UPDATE blocks SET stance = 'subjective' WHERE stance IS NULL`,
  `UPDATE blocks SET locked = 0 WHERE locked IS NULL`,
  `UPDATE blocks SET rank_score = 0 WHERE rank_score IS NULL`,
];

export default {
  register() {},

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    for (const sql of [...INDEX_STATEMENTS, ...COUNTER_BACKFILL, ...FACET_BACKFILL]) {
      try {
        await strapi.db.connection.raw(sql);
      } catch (err: any) {
        strapi.log.warn(`[bootstrap] statement skipped: ${sql.slice(0, 60)}… — ${err?.message}`);
      }
    }

    // searchText 回填：需要解析 Editor.js JSON，纯 SQL 做不到，走 document API。
    // 只补 searchText 为空的历史 Block（幂等），已有的不动。
    try {
      const stale = await strapi.documents('api::block.block').findMany({
        filters: { searchText: { $null: true } },
        fields: ['documentId', 'content'],
        limit: -1,
      });
      for (const b of stale as any[]) {
        const { searchText, excerpt, coverImageUrl } = deriveBlockFields(b.content ?? {});
        await strapi.documents('api::block.block').update({
          documentId: b.documentId,
          data: { searchText, excerpt, coverImageUrl },
        });
      }
      if (stale.length > 0) {
        strapi.log.info(`[bootstrap] searchText 回填 ${stale.length} 个 Block`);
      }
    } catch (err: any) {
      strapi.log.warn(`[bootstrap] searchText 回填跳过 — ${err?.message}`);
    }

    // block→block 内链计数回填：仅处理 outgoingLinkCount 为 null 的旧 Block（一次性），
    // reconcile 会同时校正被链 block 的 incomingLinkCount。新 Block 由 afterCreate 自动维护。
    try {
      const linkStale = await strapi.documents('api::block.block').findMany({
        filters: { outgoingLinkCount: { $null: true } },
        fields: ['documentId', 'content'],
        limit: -1,
      });
      for (const b of linkStale as any[]) {
        await reconcileBlockLinks(strapi, { documentId: b.documentId, content: b.content ?? {} });
      }
      if ((linkStale as any[]).length > 0) {
        strapi.log.info(`[bootstrap] block→block 链接回填 ${(linkStale as any[]).length} 个 Block`);
      }
    } catch (err: any) {
      strapi.log.warn(`[bootstrap] block→block 链接回填跳过 — ${err?.message}`);
    }

    // rankScore 兜底重算：cron 是主力，这里保证「刚部署/长时间没跑 cron」时排序也是对的。
    // 只覆盖有过互动的主观 Block，冷启动成本与互动量成正比而非与总量成正比。
    try {
      const updated = await recomputeAllRankScores(strapi);
      if (updated > 0) strapi.log.info(`[bootstrap] rankScore 重算 ${updated} 个 Block`);
    } catch (err: any) {
      strapi.log.warn(`[bootstrap] rankScore 重算跳过 — ${err?.message}`);
    }

    // 没配 SMTP 时「忘记密码」会一路返回成功但信永远发不出去 —— 静默失败最难查，
    // 这里在启动时喊一声，别等用户投诉才发现。
    if (!process.env.SMTP_HOST) {
      strapi.log.warn(
        '[email] 未配置 SMTP_HOST：邮件不会真正发出，「忘记密码」等功能对用户是静默失效的。' +
          '本地可跑 Mailpit（SMTP_HOST=localhost SMTP_PORT=1025），生产请配置真实 SMTP。'
      );
    }

    /**
     * 重置密码邮件里的落地址。
     *
     * Strapi 默认把它存在插件 store 里（管理后台可改），值默认是 Strapi 自己的地址 ——
     * 用户点邮件链接会跳到后端而不是前端的重置页面。这里按 FRONTEND_URL 幂等纠正，
     * 免得每次换环境都要记得去后台改一次。
     */
    try {
      const store = strapi.store({ type: 'plugin', name: 'users-permissions', key: 'advanced' });
      const advanced: any = (await store.get({})) ?? {};
      const base = FRONTEND_URL.replace(/\/$/, '');
      const wanted = `${base}/reset-password`;
      // 邮箱验证默认关：开了之后新注册用户必须点邮件才能登录，
      // 而没配 SMTP 时那封信根本发不出去 —— 等于把注册流程堵死。
      // 想开就设 EMAIL_CONFIRMATION=true，并确保 SMTP 是通的。
      const wantConfirmation = process.env.EMAIL_CONFIRMATION === 'true';
      const patch: Record<string, unknown> = {};
      if (advanced.email_reset_password !== wanted) patch.email_reset_password = wanted;
      if (!!advanced.email_confirmation !== wantConfirmation) patch.email_confirmation = wantConfirmation;
      if (advanced.email_confirmation_redirection !== base) patch.email_confirmation_redirection = base;
      if (Object.keys(patch).length > 0) {
        await store.set({ value: { ...advanced, ...patch } });
        strapi.log.info(`[bootstrap] 认证设置更新：${JSON.stringify(patch)}`);
      }
    } catch (err: any) {
      strapi.log.warn(`[bootstrap] 重置密码落地址设置跳过 — ${err?.message}`);
    }

    // Wiki 文字段存成可复用的 Block（只处理 items 里还有 type:'text' 的页，幂等）
    try {
      const n = await migrateWikiTextItems(strapi);
      if (n > 0) strapi.log.info(`[bootstrap] Wiki 文字段转为 Block：${n} 页`);
    } catch (err: any) {
      strapi.log.warn(`[bootstrap] Wiki 文字段迁移跳过 — ${err?.message}`);
    }

    // Wiki 旧页面补基线版本（只处理 version=0 的页，幂等）
    try {
      const n = await backfillBaselines(strapi);
      if (n > 0) strapi.log.info(`[bootstrap] Wiki 基线版本补齐 ${n} 页`);
    } catch (err: any) {
      strapi.log.warn(`[bootstrap] Wiki 基线版本跳过 — ${err?.message}`);
    }

    // collaboratorNames 以 collaborators 关系为准重建（幂等）。
    // 私密频道读权限按这个数组判断，残留的旧用户名会被同名新账号继承。
    try {
      const chans = await strapi.db.query('api::channel.channel').findMany({
        select: ['id', 'collaboratorNames'],
        populate: { collaborators: { select: ['username'] } },
      });
      let fixed = 0;
      for (const ch of chans as any[]) {
        const want = ((ch.collaborators ?? []) as any[]).map((c) => c.username).sort();
        const have = [...((ch.collaboratorNames ?? []) as string[])].sort();
        if (JSON.stringify(want) !== JSON.stringify(have)) {
          await strapi.db.query('api::channel.channel').update({
            where: { id: ch.id },
            data: { collaboratorNames: want },
          });
          fixed++;
        }
      }
      if (fixed > 0) strapi.log.info(`[bootstrap] collaboratorNames 校正 ${fixed} 个频道`);
    } catch (err: any) {
      strapi.log.warn(`[bootstrap] collaboratorNames 校正跳过 — ${err?.message}`);
    }

    // 提升管理员（幂等）
    for (const username of ADMIN_USERNAMES) {
      const u = await strapi.db
        .query('plugin::users-permissions.user')
        .findOne({ where: { username } });
      if (u && !u.isAdmin) {
        await strapi.db
          .query('plugin::users-permissions.user')
          .update({ where: { id: u.id }, data: { isAdmin: true } });
        strapi.log.info(`[bootstrap] promoted admin: ${username}`);
      }
    }

    for (const [roleType, actions] of Object.entries(GRANTS)) {
      const role = await strapi.db
        .query('plugin::users-permissions.role')
        .findOne({ where: { type: roleType } });
      if (!role) continue;

      for (const action of actions) {
        const existing = await strapi.db
          .query('plugin::users-permissions.permission')
          .findOne({ where: { action, role: role.id } });
        if (!existing) {
          await strapi.db
            .query('plugin::users-permissions.permission')
            .create({ data: { action, role: role.id } });
          strapi.log.info(`[bootstrap] granted ${action} -> ${roleType}`);
        }
      }
    }
  },
};
