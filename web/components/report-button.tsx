'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { submitReport } from '@/app/actions/reports';
import type { ReportTargetType } from '@/lib/types';

const REASONS = [
  'spam',
  'abuse',
  'harassment',
  'misinformation',
  'copyright',
  'other',
] as const;

/** 举报按钮：点开后弹出原因选择 + 补充说明，提交到 /reports/submit。 */
export function ReportButton({ type, id }: { type: ReportTargetType; id: string }) {
  const t = useTranslations('Report');
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>('spam');
  const [detail, setDetail] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const res = await submitReport({ type, id }, reason, detail || undefined);
      if (res.ok) {
        setDone(true);
        setOpen(false);
      } else {
        setError(res.error ?? t('submitted'));
      }
    });
  };

  if (done) {
    return <span className="text-xs text-base-content/40">{t('submitted')}</span>;
  }

  return (
    <span className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-xs text-base-content/40 hover:text-base-content"
      >
        {t('title')}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-1 w-64 rounded-lg border border-base-300 bg-base-100 p-3 text-left shadow-lg">
          <p className="mb-1 text-xs font-medium">{t('reason')}</p>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="bw-select w-full text-xs"
          >
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`reasons.${r}`)}
              </option>
            ))}
          </select>
          <textarea
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder={t('detail')}
            rows={2}
            className="bw-textarea mt-2 w-full text-xs"
          />
          {error && <p className="mt-1 text-xs text-error">{error}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs text-base-content/50 hover:text-base-content"
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={isPending}
              className="bw-btn text-xs"
            >
              {isPending ? t('submitting') : t('submit')}
            </button>
          </div>
        </div>
      )}
    </span>
  );
}
