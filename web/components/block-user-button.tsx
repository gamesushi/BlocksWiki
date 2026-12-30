'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { toggleUserBlock } from '@/app/actions/user-blocks';

/**
 * 屏蔽 / 取消屏蔽某个用户。
 *
 * 屏蔽是有后果的动作（会切断双方关注、断掉私信），所以要二次确认，
 * 用「点一下变成确认态」而不是弹窗 —— 和站内 DeleteButton 的交互一致。
 * 取消屏蔽是低风险动作，单击即可。
 */
export function BlockUserButton({
  username,
  initialBlocked,
}: {
  username: string;
  initialBlocked: boolean;
}) {
  const t = useTranslations('Block2');
  const router = useRouter();
  const [blocked, setBlocked] = useState(initialBlocked);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const run = (action: 'block' | 'unblock') => {
    setError(null);
    startTransition(async () => {
      const res = await toggleUserBlock(username, action);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setBlocked(res.blocked);
      setConfirming(false);
      router.refresh();
    });
  };

  if (blocked) {
    return (
      <span className="inline-flex items-center gap-2">
        <button
          type="button"
          onClick={() => run('unblock')}
          disabled={isPending}
          className="rounded-full border border-base-300 px-2.5 py-1 text-xs text-base-content/60 transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-40"
        >
          {isPending ? '…' : t('unblock')}
        </button>
        {error && <span className="text-xs text-error">{error}</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={() => (confirming ? run('block') : setConfirming(true))}
        onBlur={() => setConfirming(false)}
        disabled={isPending}
        className={`rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-40 ${
          confirming
            ? 'border-error/50 bg-error/10 text-error'
            : 'border-base-300 text-base-content/50 hover:border-error/40 hover:text-error'
        }`}
        title={t('blockHint')}
      >
        {isPending ? '…' : confirming ? t('blockConfirm') : t('block')}
      </button>
      {error && <span className="text-xs text-error">{error}</span>}
    </span>
  );
}
