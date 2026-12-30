'use server';

/**
 * 个人资料（头像 / 简介）。
 * 写走后端 /profile/me（只认 JWT 身份，只接受这两个字段）；
 * 读走公开的 users.find —— avatarUrl / bio 不是 private 字段，匿名访客也能看到。
 */
import { revalidatePath } from 'next/cache';
import { strapiFetch, StrapiError, type StrapiResponse } from '@/lib/strapi';
import { getTranslations } from 'next-intl/server';
import { includeAllStances } from '@/lib/blocks-query';
import type { NameCard } from '@/lib/display-name';
import { localDiscussion } from '@/lib/jpkr-discussion';

export type PublicProfile = {
  id: number | null; // 本地预览角色没有用户记录，不能对它发起账号操作。
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  followerCount: number;
};

export async function getPublicProfile(username: string): Promise<PublicProfile | null> {
  const qs = new URLSearchParams({
    'filters[username][$eq]': username,
    'fields[0]': 'username',
    'fields[1]': 'avatarUrl',
    'fields[2]': 'bio',
    'fields[3]': 'followerCount',
    'fields[4]': 'displayName',
  });
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 外部（Strapi/Editor.js）数据结构不固定，暂用 any
    const rows = await strapiFetch<any[]>(`/users?${qs}`, { revalidate: 0 });
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row) {
      const card = (await localDiscussion())?.profiles.get(username);
      return card ? { id: null, username, ...card, followerCount: 0 } : null;
    }
    return {
      id: row.id,
      username: row.username,
      displayName: row.displayName ?? null,
      avatarUrl: row.avatarUrl ?? null,
      bio: row.bio ?? null,
      followerCount: row.followerCount ?? 0,
    };
  } catch {
    return null;
  }
}

export type UpdateProfileResult = { ok: true } | { ok: false; error: string };

export async function updateProfile(input: {
  avatarUrl?: string | null;
  bio?: string | null;
  displayName?: string | null;
  notificationPrefs?: Record<string, boolean>;
}): Promise<UpdateProfileResult> {
  const t = await getTranslations('Errors');
  const body: Record<string, unknown> = {};
  if ('avatarUrl' in input) body.avatarUrl = input.avatarUrl;
  if ('bio' in input) body.bio = input.bio;
  if ('displayName' in input) body.displayName = input.displayName;
  if ('notificationPrefs' in input) body.notificationPrefs = input.notificationPrefs;
  if (Object.keys(body).length === 0) return { ok: false, error: t('actionFailed') };

  try {
    const res = await strapiFetch<StrapiResponse<{ username: string }>>('/profile/me', {
      method: 'PUT',
      body,
    });
    revalidatePath('/settings');
    if (res.data?.username) revalidatePath(`/user/${res.data.username}`);
    return { ok: true };
  } catch (err) {
    if (err instanceof StrapiError) {
      if (err.status === 401) return { ok: false, error: t('loginRequired') };
      if (err.status === 400) return { ok: false, error: err.message };
    }
    return { ok: false, error: t('actionFailed') };
  }
}

/**
 * 批量取用户展示卡片：用户名 → { 头像, 昵称 }。
 * 头像和昵称是同一批地方要用的（信息流卡片、评论区、Wiki 评价槽位），
 * 分两次查就是两倍往返，所以一次带回来。
 * users.find 对 Public 角色开放，avatarUrl / displayName 都不是 private 字段。
 */
export async function getAvatarMap(names: string[]): Promise<Record<string, NameCard>> {
  const unique = [...new Set(names.filter(Boolean))].slice(0, 60);
  if (unique.length === 0) return {};
  const qs = new URLSearchParams({
    'fields[0]': 'username',
    'fields[1]': 'avatarUrl',
    'fields[2]': 'displayName',
  });
  unique.forEach((n, i) => qs.append(`filters[username][$in][${i}]`, n));
  qs.set('pagination[pageSize]', String(unique.length));
  try {
    const rows = await strapiFetch<
      { username: string; avatarUrl?: string | null; displayName?: string | null }[]
    >(`/users?${qs}`, { revalidate: 60 });
    const map: Record<string, NameCard> = {};
    for (const r of Array.isArray(rows) ? rows : []) {
      if (r.avatarUrl || r.displayName) {
        map[r.username] = { avatarUrl: r.avatarUrl ?? null, displayName: r.displayName ?? null };
      }
    }
    return map;
  } catch {
    return {};
  }
}

const USER_PAGE_SIZE = 24;

/**
 * 某人发布的 Block 分页。用具名 server action + bind 而不是页面里的内联闭包 ——
 * 内联闭包会把 URLSearchParams 之类的不可序列化对象拖进闭包负载里。
 */
export async function loadUserBlocksPage(username: string, page: number) {
  const qs = new URLSearchParams({
    'filters[creatorName][$eq]': username,
    'sort[0]': 'createdAt:desc',
    'pagination[page]': String(page),
    'pagination[pageSize]': String(USER_PAGE_SIZE),
    'fields[0]': 'excerpt',
    'fields[1]': 'coverImageUrl',
    'fields[2]': 'blockType',
    'fields[3]': 'connectionCount',
    'fields[4]': 'commentCount',
    'fields[5]': 'creatorName',
    'fields[6]': 'sourceUrl',
  });
  // 个人主页是「这个人发过什么」的完整档案，不是信息流 —— 客观词条照样列出
  includeAllStances(qs);
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 外部（Strapi/Editor.js）数据结构不固定，暂用 any
    const res = await strapiFetch<StrapiResponse<any[]>>(`/blocks?${qs}`, { revalidate: 0 });
    const total = res.meta?.pagination?.total ?? 0;
    return { blocks: res.data, page, hasMore: page * USER_PAGE_SIZE < total };
  } catch {
    return { blocks: [], page, hasMore: false };
  }
}

/** 当前登录用户的可编辑资料 */
export async function getMyProfile(): Promise<{
  username: string;
  displayName: string | null;
  email: string;
  confirmed: boolean;
  avatarUrl: string | null;
  bio: string | null;
  notificationPrefs: Record<string, boolean>;
} | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 外部（Strapi/Editor.js）数据结构不固定，暂用 any
    const me = await strapiFetch<any>(
      '/users/me?fields[0]=username&fields[1]=avatarUrl&fields[2]=bio&fields[3]=displayName&fields[4]=email&fields[5]=confirmed&fields[6]=notificationPrefs',
      { revalidate: 0 }
    );
    if (!me?.username) return null;
    return {
      username: me.username,
      displayName: me.displayName ?? null,
      email: me.email ?? '',
      confirmed: !!me.confirmed,
      avatarUrl: me.avatarUrl ?? null,
      bio: me.bio ?? null,
      notificationPrefs: (me.notificationPrefs ?? {}) as Record<string, boolean>,
    };
  } catch {
    return null;
  }
}

export type EmailChangeResult =
  | { ok: true; email: string; confirmationRequired: boolean }
  | { ok: false; error: string };

/** 修改邮箱：需当前密码（邮箱是找回账号的唯一凭据，不能让借用会话的人悄悄改掉） */
export async function updateEmail(currentPassword: string, email: string): Promise<EmailChangeResult> {
  const t = await getTranslations('Errors');
  try {
    const res = await strapiFetch<
      StrapiResponse<{ email: string; confirmationRequired?: boolean }>
    >('/profile/email', { method: 'PUT', body: { currentPassword, email } });
    revalidatePath('/settings');
    return {
      ok: true,
      email: res.data.email,
      confirmationRequired: !!res.data.confirmationRequired,
    };
  } catch (err) {
    if (err instanceof StrapiError) {
      if (err.status === 401) return { ok: false, error: t('loginRequired') };
      if (err.status === 400) return { ok: false, error: err.message };
    }
    return { ok: false, error: t('actionFailed') };
  }
}

/** 注销账号。成功后调用方应立即登出。 */
export async function deleteMyAccount(
  currentPassword: string,
  confirmUsername: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = await getTranslations('Errors');
  try {
    // POST 而非 DELETE：Strapi 不解析 DELETE 的 body（见后端路由注释）
    await strapiFetch('/profile/delete', {
      method: 'POST',
      body: { currentPassword, confirmUsername },
    });
    return { ok: true };
  } catch (err) {
    if (err instanceof StrapiError && err.status === 400) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: t('actionFailed') };
  }
}

export type FollowListUser = {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
};

/** 关注 / 粉丝列表（公开可读） */
export async function getFollowList(
  username: string,
  kind: 'followers' | 'following',
  page = 1
): Promise<{ users: FollowListUser[]; total: number; hasMore: boolean }> {
  try {
    const res = await strapiFetch<StrapiResponse<FollowListUser[]>>(
      `/follow/list?username=${encodeURIComponent(username)}&kind=${kind}&page=${page}`,
      { revalidate: 0 }
    );
    const total = res.meta?.pagination?.total ?? res.data.length;
    const pageSize = res.meta?.pagination?.pageSize ?? 30;
    return { users: res.data, total, hasMore: page * pageSize < total };
  } catch {
    return { users: [], total: 0, hasMore: false };
  }
}
