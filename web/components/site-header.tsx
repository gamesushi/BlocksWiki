/**
 * 全站顶栏。左：品牌 + 主导航（美妆 / Wiki / 探索）；右：搜索、发布、通知、账号、风格、语言。
 * 原先首页里重复的一排导航已经并进这里。
 * 柜台主题：品牌后半段用玫瑰色，主按钮墨色；Are.na 主题：全黑白，选中项下划线。
 */
import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession, logout } from '@/app/actions/auth';
import { getUnreadCount } from '@/app/actions/notifications';
import { LocaleSwitcher } from '@/components/locale-switcher';
import { ThemeSwitcher } from '@/components/theme-switcher';
import { DmBadge } from '@/components/dm-badge';
import { Avatar } from '@/components/avatar';
import { NavLinks } from '@/components/nav-links';

export async function SiteHeader() {
  const session = await getSession();
  const me = session?.me ?? null;
  const t = await getTranslations('Nav');
  const unread = me ? await getUnreadCount() : 0;

  const nav = [
    { href: '/browse/beauty', label: t('beauty') },
    { href: '/wiki', label: t('wiki') },
    { href: '/explore', label: t('explore') },
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-base-300 bg-base-200/85 backdrop-blur-md">
      <nav className="mx-auto flex h-14 max-w-screen-2xl items-center gap-2 px-4 sm:gap-4 sm:px-6">
        <Link href="/" className="bw-heading mr-1 shrink-0 text-[17px] text-base-content sm:mr-3 sm:text-lg">
          Blocks<span className="bw-logo-accent text-primary">Wiki</span>
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          <NavLinks items={nav} />
        </div>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <Link href="/search" className="bw-nav-link px-2" aria-label={t('search')} title={t('search')}>
            <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
          </Link>
          <ThemeSwitcher />
          <LocaleSwitcher />

          {me ? (
            <>
              <Link href="/notifications" className="bw-nav-link relative px-2" aria-label={t('notifications')} title={t('notifications')}>
                <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" strokeLinejoin="round" />
                  <path d="M10.3 20a2 2 0 0 0 3.4 0" strokeLinecap="round" />
                </svg>
                {unread > 0 && (
                  <span className="bw-round absolute right-0.5 top-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 text-primary-content">
                    {unread > 9 ? '9+' : unread}
                  </span>
                )}
              </Link>
              <DmBadge />
              {me.isAdmin && (
                <Link href="/admin/reports" className="bw-nav-link hidden lg:inline-flex">
                  {t('moderation')}
                </Link>
              )}
              <Link href="/publish" className="bw-btn hidden px-3 py-1.5 sm:inline-flex">
                {t('publish')}
              </Link>
              <Link
                href={`/user/${me.username}`}
                className="flex items-center gap-1.5 text-sm text-base-content/70 transition-colors hover:text-base-content"
                title={me.username}
              >
                <Avatar username={me.username} avatarUrl={me.avatarUrl} size={26} />
              </Link>
              <Link href="/settings" className="bw-nav-link hidden lg:inline-flex">
                {t('settings')}
              </Link>
              <form action={logout} className="hidden sm:block">
                <button type="submit" className="bw-nav-link">
                  {t('logout')}
                </button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className="bw-nav-link">
                {t('login')}
              </Link>
              <Link href="/login?mode=register" className="bw-btn hidden px-3 py-1.5 sm:inline-flex">
                {t('signup')}
              </Link>
            </>
          )}
        </div>
      </nav>
      {/* 手机上主导航单独一行，可横向滑动 */}
      <div className="flex gap-1 overflow-x-auto px-3 pb-2 md:hidden">
        <NavLinks items={nav} />
        {!me && (
          <Link href="/login?mode=register" className="bw-btn ml-auto shrink-0 px-3 py-1.5 sm:hidden">
            {t('signup')}
          </Link>
        )}
      </div>
    </header>
  );
}
