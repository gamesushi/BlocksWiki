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
      className="link link-hover relative text-base-content/70 hover:text-primary"
    >
      {t('title')}
      {count > 0 && (
        <span className="badge badge-primary badge-xs absolute -right-3 -top-2">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}
