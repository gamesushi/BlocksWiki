/**
 * 昵称显示规则，全站唯一来源。
 *
 * username 是唯一标识与 URL，永不改变；displayName 是可随时改的展示名。
 * 昵称为空时回落到 username —— 别在各处各写一遍 `?? username`，
 * 漏一处就会出现"这里显示昵称、那里显示用户名"的分裂。
 *
 * 纯函数，客户端组件也能直接用（不要放进 'use server' 文件）。
 */
export type NameCard = { displayName?: string | null; avatarUrl?: string | null };

export function displayNameOf(username: string, displayName?: string | null): string {
  const trimmed = displayName?.trim();
  return trimmed || username;
}

/** 从批量取回的用户卡片里解析显示名 */
export function nameFromCards(
  username: string,
  cards?: Record<string, NameCard>
): string {
  return displayNameOf(username, cards?.[username]?.displayName);
}
