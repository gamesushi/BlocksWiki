'use server';

import { strapiFetch, StrapiError, type StrapiResponse } from '@/lib/strapi';
import { getTranslations } from 'next-intl/server';
import type { Conversation, Message } from '@/lib/types';

export async function listConversations(): Promise<Conversation[]> {
  try {
    const res = await strapiFetch<StrapiResponse<Conversation[]>>('/dm/conversations', { revalidate: 0 });
    return res.data;
  } catch {
    return [];
  }
}

export async function getMessages(conversationId: string): Promise<Message[]> {
  try {
    const res = await strapiFetch<StrapiResponse<Message[]>>(
      `/dm/thread?conversationId=${encodeURIComponent(conversationId)}`,
      { revalidate: 0 }
    );
    return res.data;
  } catch {
    return [];
  }
}

export async function dmUnreadCount(): Promise<number> {
  try {
    const res = await strapiFetch<{ data: { count: number } }>('/dm/unread-count', { revalidate: 0 });
    return res.data.count;
  } catch {
    return 0;
  }
}

export async function startConversation(
  username: string
): Promise<{ ok: boolean; error?: string; conversationId?: string }> {
  const t = await getTranslations('Errors');
  try {
    const res = await strapiFetch<{ data: { documentId: string } }>('/dm/start', {
      method: 'POST',
      body: { username },
    });
    return { ok: true, conversationId: res.data.documentId };
  } catch (err) {
    if (err instanceof StrapiError) {
      if (err.status === 401) return { ok: false, error: t('loginRequired') };
      if (err.status === 404) return { ok: false, error: t('userNotFoundOrNotNeeded') };
    }
    return { ok: false, error: t('actionFailed') };
  }
}

export async function sendMessage(
  conversationId: string,
  body: string
): Promise<{ ok: boolean; error?: string }> {
  const t = await getTranslations('Errors');
  try {
    await strapiFetch('/dm/send', { method: 'POST', body: { conversationId, body } });
    return { ok: true };
  } catch {
    return { ok: false, error: t('actionFailed') };
  }
}
