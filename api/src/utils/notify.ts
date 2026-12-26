/**
 * 生成一条站内通知。自己触发自己的动作不通知；空 recipient 跳过。
 * 全反规范化字段，无关系写入 —— 生成成本极低，失败不影响主流程。
 */
export type NotifyType =
  | 'connect_block'
  | 'connect_to_channel'
  | 'connect_channel_to_channel'
  | 'follow_user'
  | 'follow_channel'
  | 'add_collaborator'
  | 'comment_on_block'
  | 'like_block';

/**
 * 收件人是否想收这一类通知。
 * `notificationPrefs` 缺省（null / 没这个键）= 想收 —— 新增通知类型时不必回填全站用户，
 * 老用户默认还是收得到。只有显式设成 false 才静默。
 */
async function wantsNotification(strapi: any, recipientName: string, type: NotifyType): Promise<boolean> {
  try {
    const u = await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { username: recipientName },
      select: ['notificationPrefs', 'deactivated'],
    });
    if (!u || u.deactivated) return false;
    const prefs = u.notificationPrefs;
    if (!prefs || typeof prefs !== 'object') return true;
    return prefs[type] !== false;
  } catch {
    // 查不到偏好就照发 —— 少发一条通知比因为偏好查询失败而丢消息更糟
    return true;
  }
}

export async function notify(
  strapi: any,
  data: {
    recipientName?: string | null;
    actorName: string;
    type: NotifyType;
    targetBlockId?: string;
    targetChannelSlug?: string;
    targetChannelTitle?: string;
  }
): Promise<void> {
  if (!data.recipientName || data.recipientName === data.actorName) return;
  if (!(await wantsNotification(strapi, data.recipientName, data.type))) return;
  try {
    await strapi.documents('api::notification.notification').create({
      data: { ...data, read: false },
    });
  } catch (err: any) {
    strapi.log.warn(`[notify] 生成通知失败：${err?.message}`);
  }
}
