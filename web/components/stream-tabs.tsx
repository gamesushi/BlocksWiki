import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import type { StreamTab } from '@/app/actions/stream';

/**
 * 信息流档位切换。用链接（?tab=）而不是客户端 state：
 * 每一档都能被分享/收藏/后退，首屏也仍然是服务端渲染的（不必先渲染空壳再取数）。
 * 未登录时只有「最新」一档 —— 关注/推荐没有可用的图信号。
 */
export async function StreamTabs({ active, loggedIn }: { active: StreamTab; loggedIn: boolean }) {
  const t = await getTranslations('Feed');

  const tabs: { key: StreamTab; label: string; href: string }[] = [
    { key: 'latest', label: t('latest'), href: '/' },
    ...(loggedIn
      ? [
          { key: 'following' as const, label: t('following'), href: '/?tab=following' },
          { key: 'foryou' as const, label: t('forYou'), href: '/?tab=foryou' },
        ]
      : []),
  ];

  return (
    <div className="mb-6 flex gap-6 border-b border-base-300">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          scroll={false}
          aria-current={active === tab.key ? 'page' : undefined}
          className={`-mb-px border-b-2 pb-2.5 text-[15px] transition-colors duration-150 ${
            active === tab.key
              ? 'bw-title border-base-content text-base-content'
              : 'border-transparent text-base-content/50 hover:text-base-content'
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  );
}
