'use server';

/**
 * 拉黑 / 取消拉黑。
 * 命名提醒：本站的「Block」是内容单元，这里是「屏蔽用户」，两者无关。
 */
import { revalidatePath } from 'next/cache';
import { strapiFetch, StrapiError, type StrapiResponse } from '@/lib/strapi';
import { getTranslations } from 'next-intl/server';

export type BlockUserResult =
  | { ok: true; blocked: boolean; blockedNames: string[] }
  | { ok: false; error: string };

export async function toggleUserBlock(
  username: string,
  action: 'block' | 'unblock'
): Promise<BlockUserResult> {
  const t = await getTranslations('Errors');
  try {
    const res = await strapiFetch<StrapiResponse<{ blocked: boolean; blockedNames: string[] }>>(
      '/user-blocks/toggle',
      { method: 'POST', body: { username, action } }
    );
    // 屏蔽会改变信息流与个人页的可见内容，两处缓存都要失效
    revalidatePath('/');
    revalidatePath(`/user/${username}`);
    revalidatePath('/settings');
    return { ok: true, blocked: res.data.blocked, blockedNames: res.data.blockedNames ?? [] };
  } catch (err) {
    if (err instanceof StrapiError && err.status === 401) {
      return { ok: false, error: t('loginRequired') };
    }
    return { ok: false, error: t('actionFailed') };
  }
}

/** 我的屏蔽名单（设置页用） */
export async function getMyBlockedUsers(): Promise<string[]> {
  try {
    const res = await strapiFetch<StrapiResponse<string[]>>('/user-blocks/mine', { revalidate: 0 });
    return res.data ?? [];
  } catch {
    return [];
  }
}
