'use server';

import { revalidatePath } from 'next/cache';
import { strapiFetch, StrapiError, type StrapiResponse } from '@/lib/strapi';
import { getTranslations } from 'next-intl/server';
import type { Report, ReportTargetType } from '@/lib/types';

export async function submitReport(
  target: { type: ReportTargetType; id: string },
  reason: string,
  detail?: string
): Promise<{ ok: boolean; error?: string; duplicated?: boolean }> {
  const t = await getTranslations('Errors');
  try {
    const res = await strapiFetch<{ data: { duplicated?: boolean } }>('/reports/submit', {
      method: 'POST',
      body: { targetType: target.type, targetId: target.id, reason, detail },
    });
    return { ok: true, duplicated: res.data.duplicated };
  } catch (err) {
    if (err instanceof StrapiError && err.status === 401) {
      return { ok: false, error: t('loginRequired') };
    }
    return { ok: false, error: t('actionFailed') };
  }
}

export async function getReports(status?: string): Promise<Report[]> {
  try {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await strapiFetch<StrapiResponse<Report[]>>(`/reports${qs}`, { revalidate: 0 });
    return res.data;
  } catch {
    return [];
  }
}

export async function resolveReport(
  reportId: string,
  action: 'hide' | 'restore' | 'dismiss',
  note?: string
): Promise<{ ok: boolean; error?: string }> {
  const t = await getTranslations('Errors');
  try {
    await strapiFetch('/reports/resolve', {
      method: 'POST',
      body: { reportId, action, note },
    });
    revalidatePath('/admin/reports');
    return { ok: true };
  } catch {
    return { ok: false, error: t('actionFailed') };
  }
}
