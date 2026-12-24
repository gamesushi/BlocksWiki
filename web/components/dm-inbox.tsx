'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import Link from '@/i18n/navigation';
import { listConversations, getMessages, sendMessage, startConversation } from '@/app/actions/messages';
import { TimeAgo } from '@/components/time-ago';
import type { Conversation, Message } from '@/lib/types';

const POLL_MS = 5000;

/**
 * 私信收件箱：左栏会话列表 + 右栏消息线程。轮询拉取新消息（无额外基础设施）。
 * 发消息后本地即时追加并刷新；进入会话即标记已读（后端在 thread 接口内处理）。
 */
export function DmInbox({ meUsername }: { meUsername: string }) {
  const t = useTranslations('DM');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [newUser, setNewUser] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const scrollRef = useRef<HTMLDivElement>(null);

  const refreshConversations = () => {
    startTransition(async () => {
      setConversations(await listConversations());
    });
  };

  const openConversation = (id: string) => {
    setSelectedId(id);
    startTransition(async () => {
      setMessages(await getMessages(id));
    });
  };

  useEffect(() => {
    refreshConversations();
    const iv = setInterval(() => {
      refreshConversations();
      if (selectedId) {
        startTransition(async () => setMessages(await getMessages(selectedId)));
      }
    }, POLL_MS);
    return () => clearInterval(iv);
     
  }, [selectedId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  const send = () => {
    if (!selectedId || !draft.trim()) return;
    const body = draft.trim();
    setDraft('');
    setError(null);
    startTransition(async () => {
      const res = await sendMessage(selectedId, body);
      if (res.ok) {
        setMessages(await getMessages(selectedId));
        refreshConversations();
      } else {
        setError(res.error ?? t('notLoggedIn'));
      }
    });
  };

  const start = () => {
    const username = newUser.trim();
    if (!username) return;
    setError(null);
    startTransition(async () => {
      const res = await startConversation(username);
      if (res.ok && res.conversationId) {
        setNewUser('');
        refreshConversations();
        openConversation(res.conversationId);
      } else {
        setError(res.error ?? t('userNotFound'));
      }
    });
  };

  const selected = conversations.find((c) => c.documentId === selectedId) ?? null;

  return (
    <div className="grid gap-4 md:grid-cols-[280px_1fr]">
      {/* 左栏：会话列表 */}
      <aside className="rounded-xl border border-base-300/60 bg-base-100">
        <div className="flex items-center gap-2 border-b border-base-300/60 p-3">
          <input
            value={newUser}
            onChange={(e) => setNewUser(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && start()}
            placeholder={t('startPlaceholder')}
            className="bw-input flex-1 text-xs"
          />
          <button type="button" onClick={start} disabled={isPending} className="bw-btn-ghost text-xs">
            {t('startButton')}
          </button>
        </div>
        {error && <p className="px-3 pt-2 text-xs text-error">{error}</p>}
        <ul className="max-h-[60vh] overflow-y-auto">
          {conversations.length === 0 ? (
            <li className="p-4 text-xs bw-muted">{t('noConversations')}</li>
          ) : (
            conversations.map((c) => (
              <li key={c.documentId}>
                <button
                  type="button"
                  onClick={() => openConversation(c.documentId)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-base-200 ${
                    c.documentId === selectedId ? 'bg-base-200' : ''
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-base-content">{c.otherName}</span>
                    <span className="block truncate text-[11px] bw-muted">{c.lastMessagePreview || ''}</span>
                  </span>
                  {c.unread ? (
                    <span className="bw-round shrink-0 rounded-full bg-primary px-1.5 text-[10px] leading-4 text-primary-content">{c.unread > 9 ? '9+' : c.unread}</span>
                  ) : null}
                </button>
              </li>
            ))
          )}
        </ul>
      </aside>

      {/* 右栏：消息线程 */}
      <section className="flex min-h-[60vh] flex-col rounded-xl border border-base-300/60 bg-base-100">
        {!selected ? (
          <div className="flex flex-1 items-center justify-center text-sm bw-muted">
            {t('noConversations')}
          </div>
        ) : (
          <>
            <header className="border-b border-base-300/60 p-3">
              <Link href={`/user/${selected.otherName}`} className="text-sm font-medium text-base-content hover:text-primary">
                {selected.otherName}
              </Link>
            </header>
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.length === 0 ? (
                <p className="text-center text-xs bw-muted">{t('noMessages')}</p>
              ) : (
                messages.map((m) => {
                  const mine = m.senderName === meUsername;
                  return (
                    <div key={m.documentId} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
                          mine ? 'bg-primary text-primary-content' : 'bg-base-200 text-base-content'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                        <p className={`mt-0.5 text-[10px] ${mine ? 'text-primary-content/70' : 'bw-muted'}`}>
                          <TimeAgo date={m.createdAt} />
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div className="flex items-center gap-2 border-t border-base-300/60 p-3">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder={t('sendPlaceholder')}
                rows={1}
                className="bw-textarea flex-1 text-sm"
              />
              <button type="button" onClick={send} disabled={isPending || !draft.trim()} className="bw-btn">
                {t('send')}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
