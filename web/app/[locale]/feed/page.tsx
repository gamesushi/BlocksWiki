/**
 * 动态流已并入首页信息流（首页的「关注」档）。
 * 这个路由保留成跳转 —— 站内旧链接、书签、外部分享出去的 /feed 都还活着。
 */
import { redirect } from '@/i18n/navigation';
import { getSession } from '@/app/actions/auth';

export const dynamic = 'force-dynamic';

export default async function FeedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const session = await getSession();
  redirect({ href: session ? '/?tab=following' : '/', locale });
}
