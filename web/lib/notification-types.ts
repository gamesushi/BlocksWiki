import type { StrapiDoc } from './strapi';

/**
 * 通知类型清单。**这是唯一定义处** —— union 从它派生，
 * 偏好面板也遍历它，新增类型时不会出现"union 加了、面板漏了"的分裂。
 * 后端 utils/notify.ts 的 NotifyType 与 notification schema 的 enum 必须同步改
 * （两侧类型定义不共享，TS 不会替你报错，这个坑踩过一次）。
 */
export const NOTIFICATION_TYPES = [
  'connect_block',
  'connect_to_channel',
  'connect_channel_to_channel',
  'follow_user',
  'follow_channel',
  'add_collaborator',
  'comment_on_block',
  'like_block',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export type AppNotification = StrapiDoc<{
  recipientName: string;
  actorName: string;
  type: NotificationType;
  read: boolean;
  targetBlockId?: string | null;
  targetChannelSlug?: string | null;
  targetChannelTitle?: string | null;
}>;
