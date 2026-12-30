import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { previewAliases } from './lib/jpkr-preview';
import {
  JWT_COOKIE,
  REFRESH_COOKIE,
  accessCookieMaxAge,
  isExpiringSoon,
  refreshAccessToken,
  REFRESH_MAX_AGE,
} from './lib/session-token';

// Next.js 16 中 middleware 已更名为 proxy（导出 default 或 proxy 函数皆可）。
// 职责有两个：locale 协商（无前缀路径重定向到默认/协商语言，如 / -> /zh），
// 以及 access token 的主动续期。
const intl = createMiddleware(routing);

const secure = process.env.NODE_ENV === 'production';
const cookieBase = { httpOnly: true, sameSite: 'lax' as const, path: '/', secure };

/**
 * access token 只有 10 分钟，快过期就在这里换新的。
 *
 * 为什么放在 proxy 而不是只靠 strapiFetch 的 401 重试：
 *   · proxy 能写 cookie，Server Component 渲染期不能 —— 只靠 strapiFetch，
 *     新 token 常常持久化不了，每次渲染都得重新换一次；
 *   · 这里是"过期前"续期，用户导航时无感完成，不必先失败一次再补救。
 * strapiFetch 里的 401 重试仍然保留，兜住"停在页面上很久后直接发 Server Action"的情况。
 */
export default async function proxy(request: NextRequest) {
  // 仅在日韩预览库中兼容原有的个人页、关注和粉丝链接。
  if (process.env.JPKR_PREVIEW === '1' && ['GET', 'HEAD'].includes(request.method)) {
    const url = request.nextUrl.clone();
    const match = url.pathname.match(/^\/([^/]+)\/user\/([^/]+)(\/(?:following|followers))?$/);
    const handle = match && previewAliases.get(match[2]);
    if (match && handle && routing.locales.some((locale) => locale === match[1])) {
      url.pathname = `/${match[1]}/user/${handle}${match[3] ?? ''}`;
      return NextResponse.redirect(url);
    }
  }
  const response = intl(request);

  const jwt = request.cookies.get(JWT_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!jwt || !refresh || !isExpiringSoon(jwt)) return response;

  const renewed = await refreshAccessToken(refresh);
  if (!renewed) {
    // refresh 也失效了（过期/被撤销）：清干净，让用户看到明确的未登录态，
    // 而不是顶着一个永远换不来 token 的坏 cookie
    response.cookies.delete(JWT_COOKIE);
    response.cookies.delete(REFRESH_COOKIE);
    return response;
  }

  response.cookies.set(JWT_COOKIE, renewed.jwt, {
    ...cookieBase,
    maxAge: accessCookieMaxAge(renewed.jwt),
  });
  if (renewed.refreshToken) {
    response.cookies.set(REFRESH_COOKIE, renewed.refreshToken, {
      ...cookieBase,
      maxAge: REFRESH_MAX_AGE,
    });
  }
  // 让本次渲染就用上新 token，否则这一趟仍会拿过期的那个去请求
  request.cookies.set(JWT_COOKIE, renewed.jwt);

  return response;
}

export const config = {
  // 匹配所有路径，但排除：
  // - api（API routes，无语言前缀）
  // - uploads（next.config 里代理到 Strapi 的静态资源，不能加 locale 前缀）
  // - _next / _vercel（Next 内部）
  // - 含点号的路径（favicon.ico / manifest.webmanifest 等元数据文件）
  matcher: '/((?!api|uploads|_next|_vercel|.*\\..*).*)',
};
