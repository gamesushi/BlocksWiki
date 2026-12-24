/**
 * Profile controller（无 content-type 的纯自定义 API）。
 *
 * users-permissions 的 PUT /users/:id 默认只对 admin 开放，且一旦开放就会把
 * role / blocked / confirmed 这类安全字段一起暴露给用户自己改。所以资料编辑走这里：
 * 只认 ctx.state.user 的身份（不接受请求体里的用户 id），只接受白名单内的展示字段。
 *
 * avatarUrl 必须是本站上传（/uploads/…）或 http(s) 绝对地址 —— 挡住 javascript: / data: 这类
 * 会被 <img src> 或后续渲染吃进去的伪协议。
 */

const BIO_MAX = 280;
const DISPLAY_NAME_MAX = 40;
/** 注销后内容的归属名。用户行保留但不可登录 —— Wiki 词条引用了这些内容，硬删会掏空词条页。 */
const TOMBSTONE_PREFIX = 'deleted_user_';

/** 站点是否开启了邮箱验证（users-permissions 的 advanced 设置，bootstrap 按 env 写入） */
async function emailConfirmationEnabled(strapi: any): Promise<boolean> {
  try {
    const advanced = await strapi
      .store({ type: 'plugin', name: 'users-permissions', key: 'advanced' })
      .get({});
    return !!advanced?.email_confirmation;
  } catch {
    return false;
  }
}

/** 头像地址白名单：站内相对路径或 http(s) 绝对地址 */
function normalizeAvatarUrl(raw: unknown): { ok: true; value: string | null } | { ok: false } {
  if (raw === null || raw === '') return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false };
  const url = raw.trim();
  if (!url) return { ok: true, value: null };
  if (url.length > 500) return { ok: false };
  if (url.startsWith('/uploads/')) return { ok: true, value: url };
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { ok: false };
    return { ok: true, value: url };
  } catch {
    return { ok: false };
  }
}

export default {
  /** PUT /profile/me { avatarUrl?, bio? } —— 只改自己，只改这两个字段。 */
  async updateMe(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能编辑资料。');

    const body = ctx.request.body ?? {};
    const data: Record<string, unknown> = {};

    if ('avatarUrl' in body) {
      const avatar = normalizeAvatarUrl(body.avatarUrl);
      if (!avatar.ok) return ctx.badRequest('头像地址不合法。');
      data.avatarUrl = avatar.value;
    }

    if ('displayName' in body) {
      const dn = body.displayName;
      if (dn !== null && typeof dn !== 'string') return ctx.badRequest('昵称格式不合法。');
      const clean = typeof dn === 'string' ? dn.trim() : '';
      if (clean.length > DISPLAY_NAME_MAX) {
        return ctx.badRequest(`昵称过长（上限 ${DISPLAY_NAME_MAX} 字）。`);
      }
      // 空昵称 = 回落到 username 显示，不是错误
      data.displayName = clean || null;
    }

    if ('notificationPrefs' in body) {
      const prefs = body.notificationPrefs;
      if (prefs !== null && (typeof prefs !== 'object' || Array.isArray(prefs))) {
        return ctx.badRequest('通知偏好格式不合法。');
      }
      // 只收布尔值，挡住往这个 JSON 字段里塞任意结构
      const clean: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(prefs ?? {})) {
        if (typeof v === 'boolean') clean[k] = v;
      }
      data.notificationPrefs = clean;
    }

    if ('bio' in body) {
      const bio = body.bio;
      if (bio !== null && typeof bio !== 'string') return ctx.badRequest('简介格式不合法。');
      const clean = typeof bio === 'string' ? bio.trim() : '';
      if (clean.length > BIO_MAX) return ctx.badRequest(`简介过长（上限 ${BIO_MAX} 字）。`);
      data.bio = clean || null;
    }

    if (Object.keys(data).length === 0) return ctx.badRequest('没有要更新的字段。');

    const updated = await strapi.query('plugin::users-permissions.user').update({
      where: { id: user.id },
      data,
      select: ['id', 'username', 'displayName', 'avatarUrl', 'bio', 'notificationPrefs'],
    });

    return {
      data: {
        username: updated.username,
        displayName: updated.displayName ?? null,
        avatarUrl: updated.avatarUrl ?? null,
        bio: updated.bio ?? null,
        notificationPrefs: updated.notificationPrefs ?? {},
      },
    };
  },

  /**
   * PUT /profile/email { currentPassword, email }
   *
   * 改邮箱必须验密码 —— 邮箱是找回账号的唯一凭据，一个被短暂借用的会话
   * 如果能悄悄改掉它，等于把账号永久交出去。
   * 改完把 confirmed 置回 false 并发验证信（开了邮箱验证时）。
   */
  async updateEmail(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('登录后才能修改邮箱。');

    const { currentPassword, email } = ctx.request.body ?? {};
    if (typeof currentPassword !== 'string' || !currentPassword) {
      return ctx.badRequest('请输入当前密码。');
    }
    const next = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!next || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
      return ctx.badRequest('邮箱格式不合法。');
    }

    const me = await strapi.db
      .query('plugin::users-permissions.user')
      .findOne({ where: { id: user.id }, select: ['id', 'email', 'password'] });
    const ok = await strapi
      .plugin('users-permissions')
      .service('user')
      .validatePassword(currentPassword, me.password);
    if (!ok) return ctx.badRequest('当前密码不正确。');

    if (next === me.email) return { data: { email: next, changed: false } };

    const taken = await strapi.db
      .query('plugin::users-permissions.user')
      .findOne({ where: { email: next }, select: ['id'] });
    if (taken) return ctx.badRequest('该邮箱已被使用。');

    const confirmationRequired = await emailConfirmationEnabled(strapi);
    await strapi.db.query('plugin::users-permissions.user').update({
      where: { id: user.id },
      data: { email: next, confirmed: !confirmationRequired },
    });

    if (confirmationRequired) {
      try {
        const fresh = await strapi.db
          .query('plugin::users-permissions.user')
          .findOne({ where: { id: user.id } });
        await strapi.plugin('users-permissions').service('user').sendConfirmationEmail(fresh);
      } catch (err: any) {
        strapi.log.warn(`[profile] 验证邮件发送失败：${err?.message}`);
      }
    }

    return { data: { email: next, changed: true, confirmationRequired } };
  },

  /**
   * DELETE /profile/me { currentPassword, confirmUsername }
   *
   * 注销账号。**内容做匿名化而不是硬删** —— Wiki 词条大量引用用户发布的 Block，
   * 硬删会把词条页掏空、留下一堆「已移除」占位。所以：
   *   · 个人数据清干净（邮箱、头像、简介、私信、互动、关注、屏蔽）
   *   · 内容留下但归属改成墓碑名，看不出是谁
   *   · 用户行保留并标记 deactivated，登录被封死（blocked=true）
   *
   * 要求同时输入密码与用户名，是因为这个动作不可逆。
   */
  async deleteMe(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();

    const { currentPassword, confirmUsername } = ctx.request.body ?? {};
    if (typeof currentPassword !== 'string' || !currentPassword) {
      return ctx.badRequest('请输入当前密码。');
    }
    if (confirmUsername !== user.username) {
      return ctx.badRequest('请输入你的用户名以确认注销。');
    }

    const me = await strapi.db
      .query('plugin::users-permissions.user')
      .findOne({ where: { id: user.id }, select: ['id', 'username', 'password'] });
    const ok = await strapi
      .plugin('users-permissions')
      .service('user')
      .validatePassword(currentPassword, me.password);
    if (!ok) return ctx.badRequest('当前密码不正确。');

    const tombstone = `${TOMBSTONE_PREFIX}${user.id}`;

    // 1. 内容归属改名（反规范化字段是各处展示的来源，逐个改到位）
    for (const [uid, field] of [
      ['api::block.block', 'creatorName'],
      ['api::channel.channel', 'ownerName'],
      ['api::comment.comment', 'authorName'],
      ['api::connection.connection', 'connectorName'],
    ] as const) {
      try {
        await strapi.db.query(uid).updateMany({
          where: { [field]: me.username },
          data: { [field]: tombstone },
        });
      } catch (err: any) {
        strapi.log.warn(`[profile] 匿名化 ${uid}.${field} 失败：${err?.message}`);
      }
    }

    // 1b. 退出所有协作频道。私密频道的读权限按 collaboratorNames 判断，
    //     不清理的话，以后有人注册同名账号就能继承访问权。
    try {
      const chans = await strapi.db.query('api::channel.channel').findMany({
        where: { collaborators: { id: user.id } },
        select: ['id', 'collaboratorNames'],
        populate: { collaborators: { select: ['id'] } },
      });
      for (const ch of chans as any[]) {
        await strapi.db.query('api::channel.channel').update({
          where: { id: ch.id },
          data: {
            collaborators: (ch.collaborators ?? []).map((c: any) => c.id).filter((id: number) => id !== user.id),
            collaboratorNames: ((ch.collaboratorNames ?? []) as string[]).filter((n) => n !== me.username),
          },
        });
      }
    } catch (err: any) {
      strapi.log.warn(`[profile] 退出协作频道失败：${err?.message}`);
    }

    // 2. 个人痕迹删干净
    for (const [uid, where] of [
      ['api::reaction.reaction', { userId: user.id }],
      ['api::user-block.user-block', { blockerId: user.id }],
      ['api::user-block.user-block', { blockedId: user.id }],
      ['api::message.message', { senderId: user.id }],
      ['api::message.message', { recipientId: user.id }],
      ['api::notification.notification', { recipientName: me.username }],
      ['api::notification.notification', { actorName: me.username }],
      ['api::wiki-ref.wiki-ref', { creatorName: me.username }],
    ] as const) {
      try {
        await strapi.db.query(uid).deleteMany({ where });
      } catch (err: any) {
        strapi.log.warn(`[profile] 清理 ${uid} 失败：${err?.message}`);
      }
    }

    // 3. 账号本身：清空可识别信息 + 封死登录
    await strapi.db.query('plugin::users-permissions.user').update({
      where: { id: user.id },
      data: {
        username: tombstone,
        displayName: null,
        email: `${tombstone}@deleted.invalid`,
        avatarUrl: null,
        bio: null,
        blockedNames: [],
        followingNames: [],
        following: [],
        followedChannels: [],
        followerCount: 0,
        notificationPrefs: null,
        deactivated: true,
        blocked: true,
        confirmed: false,
        isAdmin: false,
      },
    });

    return { data: { deleted: true } };
  },
};
