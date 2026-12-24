/**
 * 令牌工具 —— **这个模块必须保持 Edge 运行时可用**，因为 proxy.ts 会导入它。
 *
 * 两条硬约束，破了会在构建或运行时炸：
 *   1. 不能 import `next/headers`（proxy 里没有 cookie jar，只有 request/response 上的 cookies）
 *   2. 不能用 `Buffer`（Edge 运行时没有），解 base64 用 `atob`
 * 需要读写 cookie jar 的逻辑放在 lib/session.ts，那个模块只在 Node 侧用。
 */
const STRAPI_URL = process.env.STRAPI_URL ?? 'http://localhost:1337';

export const JWT_COOKIE = 'jwt';
export const REFRESH_COOKIE = 'strapi_refresh';

/** Strapi 挂 refresh token 用的 cookie 名（见 users-permissions 的 sessions 配置） */
export const STRAPI_REFRESH_COOKIE = 'strapi_up_refresh';

/** 提前这么久就续期，避免"刚好在请求飞行途中过期" */
export const RENEW_BEFORE_MS = 60_000;

/** refresh token 的 cookie 寿命，与 Strapi 侧一致 */
export const REFRESH_MAX_AGE = 60 * 60 * 24 * 14;

/** JWT 的 payload 是 base64url，不是标准 base64 —— 直接喂给 atob 会解错 */
function decodeBase64Url(input: string): string {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  return atob(padded);
}

/** 解析 JWT 的 exp（毫秒）。解不出来就当作已过期 —— 走续期路径总比静默登出好。 */
export function tokenExpiryMs(token: string | undefined | null): number {
  if (!token) return 0;
  try {
    const payload = JSON.parse(decodeBase64Url(token.split('.')[1] ?? ''));
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

export function isExpiringSoon(token: string | undefined | null, now = Date.now()): boolean {
  return tokenExpiryMs(token) - now <= RENEW_BEFORE_MS;
}

/** access token cookie 的 maxAge：跟着 token 自己的 exp 走，拿不到就给保守的 15 分钟 */
export function accessCookieMaxAge(token: string): number {
  const exp = tokenExpiryMs(token);
  return exp > 0 ? Math.max(60, Math.floor((exp - Date.now()) / 1000)) : 900;
}

/** 从 Strapi 响应的 Set-Cookie 里抠出 refresh token 的值 */
export function extractRefreshToken(res: Response): string | null {
  // getSetCookie 会把多个 Set-Cookie 拆成数组；单个 .get 会被合并成一长串，解析容易出错
  const all: string[] =
    typeof (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie === 'function'
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 外部（Strapi/Editor.js）数据结构不固定，暂用 any
      ? (res.headers as any).getSetCookie()
      : ([res.headers.get('set-cookie')].filter(Boolean) as string[]);
  for (const raw of all) {
    // 只要主 cookie，不要 Koa 的 .sig 签名副本
    if (!raw || raw.includes(`${STRAPI_REFRESH_COOKIE}.sig=`)) continue;
    const m = raw.match(new RegExp(`(?:^|;\\s*)${STRAPI_REFRESH_COOKIE}=([^;]+)`));
    if (m) return m[1];
  }
  return null;
}

/**
 * 用 refresh token 换一个新的 access token。
 * 只负责换，不负责写 cookie —— 调用方所处的上下文不一定允许写。
 */
export async function refreshAccessToken(
  refreshToken: string
): Promise<{ jwt: string; refreshToken: string | null } | null> {
  try {
    const res = await fetch(`${STRAPI_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `${STRAPI_REFRESH_COOKIE}=${refreshToken}`,
      },
      body: '{}',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const rotated = extractRefreshToken(res);
    const payload = await res.json();
    if (!payload?.jwt) return null;
    return { jwt: payload.jwt, refreshToken: rotated };
  } catch {
    return null;
  }
}
