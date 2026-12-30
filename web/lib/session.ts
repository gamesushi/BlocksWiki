/**
 * 会话 cookie 的读写 —— 账号系统的地基（Node 侧专用，用到 next/headers 的 cookie jar）。
 * 纯令牌工具在 lib/session-token.ts，那个模块 proxy 也要用，必须 Edge 兼容。
 *
 * 背景（踩过的坑）：后端配了 `jwtManagement: 'refresh'`，Strapi 签发的 access token
 * **只有 10 分钟**，refresh token 以 httpOnly cookie 的形式挂在 Strapi 自己的域上。
 * 前端最初只把 access token 存进自己的 cookie（还写了 30 天有效期），从不续期 ——
 * 结果就是用户登录 10 分钟后被静默登出：读请求被 strapiFetch 的「401 降级为匿名」
 * 兜住、页面看起来像登出，写请求直接 401 失败。
 *
 * 现在的模型：
 *   jwt              前端域的 httpOnly cookie，存 access token，有效期与 token 对齐
 *   strapi_refresh   前端域的 httpOnly cookie，存 Strapi 那份 refresh token 的值
 * 前端调 Strapi 是服务端到服务端，浏览器根本看不到 Strapi 的 Set-Cookie，
 * 所以登录时必须把 refresh token 从响应头里取出来、转存成我们自己的 cookie。
 */
import { cookies } from 'next/headers';
import { JWT_COOKIE, REFRESH_COOKIE, REFRESH_MAX_AGE, accessCookieMaxAge } from './session-token';

export {
  JWT_COOKIE,
  REFRESH_COOKIE,
  STRAPI_REFRESH_COOKIE,
  extractRefreshToken,
  isExpiringSoon,
  refreshAccessToken,
  tokenExpiryMs,
} from './session-token';

const baseCookie = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  secure: process.env.NODE_ENV === 'production',
} as const;

/**
 * 写 access token cookie。有效期跟着 token 自己的 exp 走 ——
 * 写一个比 token 长得多的 maxAge 只会制造"cookie 还在但已经不好使"的假象。
 */
export async function setAccessToken(token: string) {
  (await cookies()).set(JWT_COOKIE, token, { ...baseCookie, maxAge: accessCookieMaxAge(token) });
}

export async function setRefreshToken(token: string) {
  (await cookies()).set(REFRESH_COOKIE, token, { ...baseCookie, maxAge: REFRESH_MAX_AGE });
}

export async function getRefreshToken(): Promise<string | undefined> {
  return (await cookies()).get(REFRESH_COOKIE)?.value;
}

export async function clearSessionCookies() {
  const jar = await cookies();
  jar.delete(JWT_COOKIE);
  jar.delete(REFRESH_COOKIE);
}

/**
 * 尽力把新令牌写进 cookie。
 *
 * Server Component 渲染期间是**不允许**写 cookie 的（Next 会抛错），而 strapiFetch
 * 在 Server Component 和 Server Action 里都会跑。所以这里 try/catch 兜住：
 * 写不进去也没关系 —— 本次请求已经拿到可用的新 token，持久化交给下一次
 * 能写 cookie 的时机（proxy 或某个 Server Action）。
 */
export async function persistTokensBestEffort(jwt: string, refresh: string | null) {
  try {
    await setAccessToken(jwt);
    if (refresh) await setRefreshToken(refresh);
  } catch {
    /* Server Component 渲染期不能写 cookie，忽略 */
  }
}
