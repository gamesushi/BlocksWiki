'use client';

import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { getReports, resolveReport } from '@/app/actions/reports';
import type { Report } from '@/lib/types';

const STATUSES: Array<'pending' | 'all'> = ['pending', 'all'];

/**
 * 审核队列（仅管理员可见，由页面层校验 isAdmin）。
 * 列出举报单，支持下架 / 恢复 / 驳回，并填写处理备注。
 */
export function ModerationQueue() {
  const t = useTranslations('Moderation');
  const tr = useTranslations('Report');
  const [status, setStatus] = useState<'pending' | 'all'>('pending');
  const [reports, setReports] = useState<Report[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  const load = () => {
    startTransition(async () => {
      setReports(await getReports(status === 'all' ? undefined : status));
    });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const act = (reportId: string, action: 'hide' | 'restore' | 'dismiss') => {
    startTransition(async () => {
      const res = await resolveReport(reportId, action, notes[reportId] || undefined);
      if (res.ok) load();
    });
  };

  return (
    <div>
      <div className="mb-4 flex gap-2">
        {STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={`bw-btn-ghost text-xs ${status === s ? 'text-primary' : ''}`}
          >
            {s === 'pending' ? t('pending') : t('resolved')}
          </button>
        ))}
      </div>

      {reports.length === 0 ? (
        <p className="text-sm bw-muted">{t('empty')}</p>
      ) : (
        <ul className="space-y-3">
          {reports.map((r) => (
            <li key={r.documentId} className="rounded-lg border border-base-300/60 bg-base-100 p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="font-medium capitalize text-base-content">{r.targetType}</span>
                <span className="bw-muted">#{r.targetId}</span>
                <span className="badge badge-ghost badge-sm">{tr(`reasons.${r.reason}`)}</span>
                <span className={`badge badge-sm ${
                  r.status === 'pending' ? 'badge-warning' : r.status === 'resolved' ? 'badge-success' : 'badge-ghost'
                }`}>
                  {t(r.status)}
                </span>
              </div>
              {r.detail && <p className="mt-1 text-xs text-base-content/70">{r.detail}</p>}
              <p className="mt-1 text-[11px] bw-muted">
                {t('reporter')}: {r.reporterName} · {t('author')}: {r.targetAuthorName}
              </p>
              {r.status === 'pending' && (
                <div className="mt-3 space-y-2">
                  <textarea
                    value={notes[r.documentId] ?? ''}
                    onChange={(e) => setNotes((n) => ({ ...n, [r.documentId]: e.target.value }))}
                    placeholder={t('note')}
                    rows={1}
                    className="bw-textarea w-full text-xs"
                  />
                  <div className="flex gap-2">
                    <button type="button" onClick={() => act(r.documentId, 'hide')} disabled={isPending} className="bw-btn text-xs">
                      {t('hide')}
                    </button>
                    <button type="button" onClick={() => act(r.documentId, 'restore')} disabled={isPending} className="bw-btn-ghost text-xs">
                      {t('restore')}
                    </button>
                    <button type="button" onClick={() => act(r.documentId, 'dismiss')} disabled={isPending} className="bw-btn-ghost text-xs">
                      {t('dismiss')}
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
