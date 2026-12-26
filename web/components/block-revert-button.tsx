'use client';

/**
 * 把共管内容（单品、词条）回滚到某一版。两击确认，交互同 WikiRevertButton。
 * 回滚会生成新的一版，不删除任何历史。
 */
import { useRef, useState, useTransition } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { revertBlock } from '@/app/actions/blocks';

export function BlockRevertButton({
  documentId,
  version,
  baseRevision,
}: {
  documentId: string;
  version: number;
  baseRevision: number;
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
      const r = await revertBlock(documentId, version, baseRevision);
      if (r.ok) router.push(`/block/${documentId}`);
      else setError(r.error ?? null);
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
