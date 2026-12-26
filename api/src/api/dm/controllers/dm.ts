/**
 * DM 控制器（无 content-type 的纯自定义 API）。
 * 会话与消息数据落在 conversation / message 两个 content-type（由本控制器经 document service 直接读写，
 * 不经 RBAC 路由），故只需在此暴露自定义 action 并在 bootstrap 的 GRANTS 注册。
 *
 * 设计要点：
 * - 参与者/收发件人以标量 id + 反规范化用户名存储，避免 user 关系在 API 响应里被 sanitize。
 * - 会话按 pairKey（双方 id 升序拼接）唯一，保证两人之间只有一个会话。
 * - 鉴权全部在 controller 内用 ctx.state.user 把关（与 follow / notification 一致）。
 */
import { eitherBlocked } from '../../../utils/user-blocks';

export default {
  /** POST /dm/start { username } —— 找到或创建与某用户的会话，返回 conversation。 */
  async start(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能发私信。');

    const { username } = ctx.request.body ?? {};
    if (typeof username !== 'string' || !username.trim()) {
      return ctx.badRequest('username 必填。');
    }
    if (username === user.username) return ctx.badRequest('不能给自己发消息。');

    const target = await strapi.db
      .query('plugin::users-permissions.user')
      .findOne({ where: { username } });
    if (!target) return ctx.notFound('该用户不存在。');
    // 任一方向的拉黑都挡住 —— 被拉黑的人不能来私信，拉黑的人也不该被塞进会话里
    if (await eitherBlocked(strapi, user.id, target.id)) {
      return ctx.forbidden('你与该用户之间存在屏蔽，无法发起私信。');
    }

    const a = user.id;
    const b = target.id;
    const pairKey = a < b ? `${a}:${b}` : `${b}:${a}`;
    const [aName, bName] = a < b ? [user.username, target.username] : [target.username, user.username];

    let conv = await strapi.documents('api::conversation.conversation').findFirst({ filters: { pairKey } });
    if (!conv) {
      conv = await strapi.documents('api::conversation.conversation').create({
        data: { participantAId: Math.min(a, b), participantBId: Math.max(a, b), pairKey, participantAName: aName, participantBName: bName },
      });
    }
    return { data: conv };
  },

  /** GET /dm/conversations —— 我的会话列表（含对方信息 + 未读数 + 最近预览）。 */
  async conversations(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();

    const convs = await strapi.documents('api::conversation.conversation').findMany({
      filters: { $or: [{ participantAId: user.id }, { participantBId: user.id }] },
      sort: ['lastMessageAt:desc'],
      limit: 50,
    });

    const result = await Promise.all(
      (convs as any[]).map(async (c) => {
        const isA = c.participantAId === user.id;
        const otherId = isA ? c.participantBId : c.participantAId;
        const otherName = isA ? c.participantBName : c.participantAName;
        const unread = await strapi.documents('api::message.message').count({
          filters: { conversation: { documentId: c.documentId }, recipientId: user.id, read: false },
        });
        return { ...c, otherId, otherName, unread };
      })
    );
    return { data: result };
  },

  /** GET /dm/thread?conversationId= —— 某会话的消息（仅参与者），读后标记已读。 */
  async thread(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();

    const conversationId = (ctx.query as any).conversationId;
    if (typeof conversationId !== 'string') return ctx.badRequest('conversationId 必填。');

    const conv = await strapi.documents('api::conversation.conversation').findOne({
      documentId: conversationId,
      fields: ['participantAId', 'participantBId'],
    });
    if (!conv) return ctx.notFound('会话不存在。');
    if (conv.participantAId !== user.id && conv.participantBId !== user.id) {
      return ctx.forbidden('无权查看此会话。');
    }

    const msgs = await strapi.documents('api::message.message').findMany({
      filters: { conversation: { documentId: conversationId } },
      sort: ['createdAt:asc'],
      limit: 200,
    });

    const unread = (msgs as any[]).filter((m) => m.recipientId === user.id && !m.read);
    for (const m of unread) {
      await strapi.documents('api::message.message').update({ documentId: m.documentId, data: { read: true } });
    }
    return { data: msgs };
  },

  /** POST /dm/send { conversationId, body } —— 在会话内发消息，更新会话预览。 */
  async send(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();

    const { conversationId, body } = ctx.request.body ?? {};
    if (typeof conversationId !== 'string' || typeof body !== 'string' || !body.trim()) {
      return ctx.badRequest('conversationId 与 body 必填。');
    }

    const conv = await strapi.documents('api::conversation.conversation').findOne({
      documentId: conversationId,
      fields: ['participantAId', 'participantBId', 'participantAName', 'participantBName'],
    });
    if (!conv) return ctx.notFound('会话不存在。');
    if (conv.participantAId !== user.id && conv.participantBId !== user.id) {
      return ctx.forbidden('无权在此会话发消息。');
    }

    const isA = conv.participantAId === user.id;
    const recipientId = (isA ? conv.participantBId : conv.participantAId) ?? user.id;
    const recipientName = (isA ? conv.participantBName : conv.participantAName) ?? user.username;

    // 会话可能是拉黑之前就建好的，所以发送时必须再判一次 —— 只在 start 处拦是拦不住的
    if (await eitherBlocked(strapi, user.id, recipientId)) {
      return ctx.forbidden('你与该用户之间存在屏蔽，无法发送消息。');
    }

    const msg = await strapi.documents('api::message.message').create({
      data: {
        conversation: conversationId,
        senderId: user.id,
        senderName: user.username,
        recipientId,
        recipientName,
        body: body.trim().slice(0, 4000),
        read: false,
      },
    });

    await strapi.documents('api::conversation.conversation').update({
      documentId: conversationId,
      data: { lastMessagePreview: body.trim().slice(0, 120), lastMessageAt: new Date().toISOString() },
    });

    return { data: msg };
  },

  /** GET /dm/unread-count —— 我的未读私信总数（顶栏红点用）。 */
  async unreadCount(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    const count = await strapi.documents('api::message.message').count({
      filters: { recipientId: user.id, read: false },
    });
    return { data: { count } };
  },
};
