'use client';

import Link from '@/i18n/navigation';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { dmUnreadCount } from '@/app/actions/messages';

const POLL_MS = 15000;

/** 顶栏私信入口：轮询未读数并显示红点。 */
export function DmBadge() {
  const t = useTranslations('DM');
  const [count, setCount] = useState(0);

  useEffect(() => {
    const tick = () => {
      dmUnreadCount().then(setCount).catch(() => {});
    };
    tick();
    const iv = setInterval(tick, POLL_MS);
    return () => clearInterval(iv);
  }, []);

  return (
    <Link
      href="/messages"
      className="bw-nav-link relative px-2"
      aria-label={t('title')}
      title={t('title')}
    >
      <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M4 5h16v11H8l-4 4z" strokeLinejoin="round" />
      </svg>
      {count > 0 && (
        <span className="bw-round absolute right-0.5 top-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 text-primary-content">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}
