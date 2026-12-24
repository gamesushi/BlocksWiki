'use client';

import { useRouter } from '@/i18n/navigation';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { startConversation } from '@/app/actions/messages';

/** 用户主页的「发私信」按钮：创建/复用会话并跳转到收件箱。 */
export function MessageUserButton({ username }: { username: string }) {
  const t = useTranslations('DM');
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const onClick = () => {
    setError(null);
    startTransition(async () => {
      const res = await startConversation(username);
      if (res.ok && res.conversationId) {
        router.push('/messages');
      } else {
        setError(res.error ?? t('userNotFound'));
      }
    });
  };

  return (
    <>
      <button type="button" onClick={onClick} disabled={isPending} className="bw-btn-ghost text-xs">
        {t('newMessage')}
      </button>
      {error && <span className="text-xs text-error">{error}</span>}
    </>
  );
}
