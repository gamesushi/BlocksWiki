'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import Link from '@/i18n/navigation';
import { Avatar } from '@/components/avatar';
import { toggleUserBlock } from '@/app/actions/user-blocks';

/** 设置页的屏蔽名单：能看见自己屏蔽了谁，也能就地解除 */
export function BlockedUsersList({ initialNames }: { initialNames: string[] }) {
  const t = useTranslations('Block2');
  const [names, setNames] = useState(initialNames);
  const [isPending, startTransition] = useTransition();

  const unblock = (username: string) => {
    // 乐观移除：这是低风险动作，失败了再把它放回去
    const snapshot = names;
    setNames((prev) => prev.filter((n) => n !== username));
    startTransition(async () => {
      const res = await toggleUserBlock(username, 'unblock');
      if (!res.ok) setNames(snapshot);
    });
  };

  if (names.length === 0) {
    return <p className="text-sm bw-muted">{t('noBlocked')}</p>;
  }

  return (
    <ul className="space-y-2">
      {names.map((username) => (
        <li
          key={username}
          className="flex items-center gap-2 rounded-lg border border-base-300/60 px-3 py-2"
        >
          <Avatar username={username} size={24} />
          <Link href={`/user/${username}`} className="flex-1 text-sm hover:text-primary">
            {username}
          </Link>
          <button
            type="button"
            onClick={() => unblock(username)}
            disabled={isPending}
            className="rounded-full border border-base-300 px-2.5 py-1 text-xs text-base-content/60 transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-40"
          >
            {t('unblock')}
          </button>
        </li>
      ))}
    </ul>
  );
}
