'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { setBlockStance } from '@/app/actions/blocks';

/**
 * 立场切换（仅管理员可见；后端还会再校验一次）。
 *
 * 这是个有后果的动作 —— 提升为客观会让内容立刻退出信息流、并从作者手里
 * 收走编辑权。所以不做乐观 UI：等服务端确认再改状态，然后 refresh 让
 * 页面上的锁定提示、编辑按钮一起跟着变。
 */
export function StanceToggle({
  blockId,
  initialStance,
}: {
  blockId: string;
  initialStance: 'subjective' | 'objective';
}) {
  const t = useTranslations('Wiki');
  const router = useRouter();
  const [stance, setStance] = useState(initialStance);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isObjective = stance === 'objective';

  const toggle = () => {
    const next = isObjective ? 'subjective' : 'objective';
    setError(null);
    startTransition(async () => {
      const res = await setBlockStance(blockId, next);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setStance(res.stance);
      router.refresh();
    });
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        disabled={isPending}
        className={`rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-40 ${
          isObjective
            ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15'
            : 'border-base-300 text-base-content/60 hover:border-primary/40 hover:text-primary'
        }`}
        title={isObjective ? t('demoteHint') : t('promoteHint')}
      >
        {isPending ? '…' : isObjective ? t('demoteToOpinion') : t('promoteToCanonical')}
      </button>
      {error && <span className="text-xs text-error">{error}</span>}
    </span>
  );
}
