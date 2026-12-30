'use server';

/**
 * 认证：users-permissions 的 JWT 存 httpOnly cookie，前端 JS 永远接触不到 token。
 */
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import {
  JWT_COOKIE,
  REFRESH_COOKIE,
  STRAPI_REFRESH_COOKIE,
  clearSessionCookies,
  extractRefreshToken,
  setAccessToken,
  setRefreshToken,
} from '@/lib/session';
import type { UserSummary } from '@/lib/types';

const STRAPI_URL = process.env.STRAPI_URL ?? 'http://localhost:1337';

export type AuthState = { error: string } | null;

/**
 * 登录/注册成功后落地两个令牌。
 *
 * refresh token 只以 Set-Cookie 的形式挂在 Strapi 的响应上，而前端调 Strapi 是
 * 服务端到服务端 —— 浏览器根本看不到那个 Set-Cookie。所以必须在这里从响应头
 * 里把它抠出来转存成前端域的 cookie，否则续期就无从谈起（这正是当初
 * "登录 10 分钟后静默登出"的根因）。
 */
async function persistSession(res: Response, jwt: string) {
  await setAccessToken(jwt);
  const refresh = extractRefreshToken(res);
  if (refresh) await setRefreshToken(refresh);
}

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const t = await getTranslations('Errors');
  const identifier = String(formData.get('identifier') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (!identifier || !password) return { error: t('loginRequiredFields') };

  try {
    const res = await fetch(`${STRAPI_URL}/api/auth/local`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
      cache: 'no-store',
    });
    const payload = await res.json();
    if (!res.ok) return { error: payload?.error?.message ?? t('loginFailed') };
    await persistSession(res, payload.jwt);
  } catch {
    return { error: t('serverUnreachable') };
  }

  redirect('/');
}

export async function register(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const t = await getTranslations('Errors');
  const username = String(formData.get('username') ?? '').trim();
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (!username || !email || !password) return { error: t('registerRequiredFields') };

  try {
    const res = await fetch(`${STRAPI_URL}/api/auth/local/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password }),
      cache: 'no-store',
    });
    const payload = await res.json();
    if (!res.ok) return { error: payload?.error?.message ?? t('registerFailed') };
    await persistSession(res, payload.jwt);
  } catch {
    return { error: t('serverUnreachable') };
  }

  redirect('/');
}

/**
 * 退出登录。
 *
 * 只删本地 cookie 是不够的：refresh token 在 Strapi 侧还活 14 天，
 * 谁拿到它照样能换出新的 access token —— 共用电脑上的「退出」就成了摆设。
 * 所以先请服务端撤销会话，再清 cookie。
 *
 * 撤销失败也照常清 cookie 并跳转：本地登出是用户此刻最在意的事，
 * 不能因为服务端一个请求失败就把人卡在登录态里。
 */
export async function logout() {
  const jar = await cookies();
  const jwt = jar.get(JWT_COOKIE)?.value;
  const refresh = jar.get(REFRESH_COOKIE)?.value;

  if (jwt || refresh) {
    try {
      await fetch(`${STRAPI_URL}/api/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
          ...(refresh ? { Cookie: `${STRAPI_REFRESH_COOKIE}=${refresh}` } : {}),
        },
        body: '{}',
        cache: 'no-store',
      });
    } catch {
      /* 服务端撤销失败不阻断本地登出 */
    }
  }

  await clearSessionCookies();
  redirect('/login');
}

export async function getMe(): Promise<UserSummary | null> {
  const jwt = (await cookies()).get(JWT_COOKIE)?.value;
  if (!jwt) return null;
  try {
    const res = await fetch(`${STRAPI_URL}/api/users/me?fields[0]=username`, {
      headers: { Authorization: `Bearer ${jwt}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export type ChannelSummary = { documentId: string; title: string; slug: string };
export type Session = {
  me: UserSummary;
  channels: ChannelSummary[];
  /** 我关注的用户名（followingNames 反规范化） */
  following: string[];
  /** 我关注的频道 documentId */
  followedChannelIds: string[];
  /** 我屏蔽的用户名 —— 信息流与评论区据此过滤 */
  blockedNames: string[];
};

/**
 * 当前用户 + 可连结的 Channel 列表（自己拥有的 + 作为协作者的）。
 * users-permissions 禁止 `filters[owner][id]` 这类对 user 关系的过滤，
 * 故从 /users/me 反向 populate 两个关系再合并去重。
 */
export async function getSession(): Promise<Session | null> {
  const jwt = (await cookies()).get(JWT_COOKIE)?.value;
  if (!jwt) return null;
  try {
    const qs =
      'fields[0]=username' +
      '&fields[1]=isAdmin' +
      '&fields[2]=followingNames' +
      '&fields[3]=avatarUrl' +
      '&fields[4]=blockedNames' +
      '&populate[channels][fields][0]=title' +
      '&populate[channels][fields][1]=slug' +
      '&populate[channels][sort][0]=createdAt:desc' +
      '&populate[collaboratingChannels][fields][0]=title' +
      '&populate[collaboratingChannels][fields][1]=slug' +
      '&populate[collaboratingChannels][sort][0]=createdAt:desc' +
      '&populate[followedChannels][fields][0]=documentId';
    const res = await fetch(`${STRAPI_URL}/api/users/me?${qs}`, {
      headers: { Authorization: `Bearer ${jwt}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const me = await res.json();

    const seen = new Set<string>();
    const channels: ChannelSummary[] = [];
    for (const ch of [...(me.channels ?? []), ...(me.collaboratingChannels ?? [])]) {
      if (!ch?.documentId || seen.has(ch.documentId)) continue;
      seen.add(ch.documentId);
      channels.push({ documentId: ch.documentId, title: ch.title, slug: ch.slug });
    }

    return {
      me: {
        id: me.id,
        username: me.username,
        isAdmin: !!me.isAdmin,
        avatarUrl: me.avatarUrl ?? null,
      },
      channels,
      following: Array.isArray(me.followingNames) ? me.followingNames : [],
      followedChannelIds: (me.followedChannels ?? []).map((c: { documentId: string }) => c.documentId),
      blockedNames: Array.isArray(me.blockedNames) ? me.blockedNames : [],
    };
  } catch {
    return null;
  }
}

export type PasswordActionState = { error?: string; ok?: boolean } | null;

/**
 * 忘记密码：请求重置邮件。
 *
 * **无论邮箱是否存在都返回成功** —— 如果只有已注册邮箱才提示成功，
 * 这个接口就变成了「用户邮箱枚举器」，谁都能拿它撞出站内注册过哪些邮箱。
 */
export async function requestPasswordReset(
  _prev: PasswordActionState,
  formData: FormData
): Promise<PasswordActionState> {
  const t = await getTranslations('Errors');
  const email = String(formData.get('email') ?? '').trim();
  if (!email) return { error: t('emailRequired') };

  try {
    await fetch(`${STRAPI_URL}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
      cache: 'no-store',
    });
  } catch {
    return { error: t('serverUnreachable') };
  }
  return { ok: true };
}

/** 用邮件里的 code 重置密码；成功后直接建立会话，省得再让用户登录一次 */
export async function resetPassword(
  _prev: PasswordActionState,
  formData: FormData
): Promise<PasswordActionState> {
  const t = await getTranslations('Errors');
  const code = String(formData.get('code') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const passwordConfirmation = String(formData.get('passwordConfirmation') ?? '');
  if (!code) return { error: t('resetCodeMissing') };
  if (!password) return { error: t('passwordRequired') };
  if (password !== passwordConfirmation) return { error: t('passwordMismatch') };

  try {
    const res = await fetch(`${STRAPI_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, password, passwordConfirmation }),
      cache: 'no-store',
    });
    const payload = await res.json();
    if (!res.ok) return { error: payload?.error?.message ?? t('resetFailed') };
    await persistSession(res, payload.jwt);
  } catch {
    return { error: t('serverUnreachable') };
  }

  redirect('/');
}

/** 修改密码（已登录）。Strapi 会校验旧密码，改完换发新令牌，这里顺手落地。 */
export async function changePassword(
  _prev: PasswordActionState,
  formData: FormData
): Promise<PasswordActionState> {
  const t = await getTranslations('Errors');
  const jwt = (await cookies()).get(JWT_COOKIE)?.value;
  if (!jwt) return { error: t('loginRequired') };

  const currentPassword = String(formData.get('currentPassword') ?? '');
  const password = String(formData.get('password') ?? '');
  const passwordConfirmation = String(formData.get('passwordConfirmation') ?? '');
  if (!currentPassword || !password) return { error: t('passwordRequired') };
  if (password !== passwordConfirmation) return { error: t('passwordMismatch') };

  try {
    const res = await fetch(`${STRAPI_URL}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
      body: JSON.stringify({ currentPassword, password, passwordConfirmation }),
      cache: 'no-store',
    });
    const payload = await res.json();
    if (!res.ok) return { error: payload?.error?.message ?? t('changePasswordFailed') };
    if (payload?.jwt) await persistSession(res, payload.jwt);
  } catch {
    return { error: t('serverUnreachable') };
  }
  return { ok: true };
}
