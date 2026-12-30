/**
 * Strapi v5 极简客户端（服务端组件 / Server Actions 共用）。
 * 认证：users-permissions JWT 存 httpOnly cookie（登录时由 /api/auth/local 写入）。
 */
import { cookies } from 'next/headers';
import { REFRESH_COOKIE, persistTokensBestEffort, refreshAccessToken } from './session';

const STRAPI_URL = process.env.STRAPI_URL ?? 'http://localhost:1337';

export type StrapiDoc<T> = T & {
  id: number;
  documentId: string;
  createdAt: string;
  updatedAt: string;
};

export type StrapiResponse<T> = {
  data: T;
  meta?: { pagination?: { page: number; pageSize: number; total: number } };
};

type FetchOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Next.js 缓存标签，配合 revalidateTag 做精确失效 */
  tags?: string[];
  revalidate?: number;
};

export async function strapiFetch<T>(
  path: string,
  { method = 'GET', body, tags, revalidate }: FetchOptions = {}
): Promise<T> {
  const jwt = (await cookies()).get('jwt')?.value;

  const doFetch = (token?: string) =>
    fetch(`${STRAPI_URL}/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      // 所有请求都不走 Next 数据缓存，避免旧响应被持久化（Strapi 内容动态）
      cache: 'no-store' as const,
      next: {
        ...(tags ? { tags } : {}),
      },
    });

  let res = await doFetch(jwt);

  // 401 的处理分两步，顺序不能反：
  //   ① 先拿 refresh token 换新的 access token 重试 —— access token 只有 10 分钟，
  //      过期是常态而不是异常，这一步才是登录态能活过 10 分钟的原因；
  //   ② 换不到（refresh 也过期/被撤销）才降级。降级只对公共读生效，
  //      否则一个坏 cookie 会让访客看到整站 500。
  //
  // 曾经只有 ②，于是「token 该续期了」被伪装成「这人没登录」，
  // 表现为登录 10 分钟后静默登出。
  if (res.status === 401 && jwt) {
    const refresh = (await cookies()).get(REFRESH_COOKIE)?.value;
    if (refresh) {
      const renewed = await refreshAccessToken(refresh);
      if (renewed) {
        await persistTokensBestEffort(renewed.jwt, renewed.refreshToken);
        res = await doFetch(renewed.jwt);
      }
    }
    if (res.status === 401 && method === 'GET') {
      res = await doFetch(undefined);
    }
  }

  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    throw new StrapiError(
      detail?.error?.message ?? `Strapi ${method} ${path} failed (${res.status})`,
      res.status
    );
  }
  return res.json();
}

export class StrapiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'StrapiError';
  }
}
