'use client';

/**
 * 回滚到某一版。两击确认（同 DeleteButton 的交互）：第一击进入确认态，3 秒内再点才执行。
 * 回滚不会删除任何历史，只是把这一版写回为新的一版。
 */
import { useRef, useState, useTransition } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { revertWikiPage } from '@/app/actions/wiki';

export function WikiRevertButton({
  slug,
  version,
  baseVersion,
}: {
  slug: string;
  version: number;
  baseVersion: number;
}) {
  const t = useTranslations('Wiki');
  const [arming, setArming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const router = useRouter();

  const onClick = () => {
    setError(null);
    if (!arming) {
      setArming(true);
      timer.current = setTimeout(() => setArming(false), 3000);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    setArming(false);
    startTransition(async () => {
      const r = await revertWikiPage(slug, version, baseVersion);
      if (r.ok) router.push(`/wiki/${slug}`);
      else setError(r.error);
    });
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={onClick}
        disabled={isPending}
        className={`rounded-full border px-4 py-1.5 text-xs transition disabled:opacity-40 ${
          arming ? 'border-warning text-warning' : 'border-base-300 text-base-content/70 hover:border-primary'
        }`}
      >
        {isPending ? t('reverting') : arming ? t('revertConfirm') : t('revertToThis')}
      </button>
      {error && <span className="text-xs text-error">{error}</span>}
    </span>
  );
}
