'use client';

/**
 * Block 下的评论区：列表 + 发布表单。
 * 服务端渲染初始列表，客户端追加新评论（不整页刷新）；删除走单击 ✕（低风险动作，无需二次确认）。
 */
import Link from '@/i18n/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { postComment, deleteComment } from '@/app/actions/comments';
import { ReportButton } from '@/components/report-button';
import { Avatar } from '@/components/avatar';
import { nameFromCards, type NameCard } from '@/lib/display-name';
import type { DiscussionEntry } from '@/lib/jpkr-discussion';
import { TimeAgo } from '@/components/time-ago';

// A source on its own line can be followed without copying a long URL.
// Keep all other text literal. Never accept markup or a user-specified link label.
function CommentBody({ body }: { body: string }) {
  return body.split(/\r?\n/).map((line, i) => {
    if (/^https:\/\/[^\s]+$/i.test(line) && URL.canParse(line)) {
      const url = new URL(line);
      if (!url.username && !url.password && url.protocol === 'https:') {
        return (
          <a key={i} href={url.href} target="_blank" rel="ugc nofollow noopener noreferrer"
            className="block w-fit text-sm text-primary underline underline-offset-2" title={url.href}>
            {url.host} ↗
          </a>
        );
      }
    }
    return <span key={i} className="block min-h-[0.75em] whitespace-pre-wrap">{line}</span>;
  });
}

export function CommentSection({
  blockId,
  initialComments,
  me,
  avatars = {},
  simulatedAuthors = [],
  localPreview = false,
  previewTimes,
}: {
  blockId: string;
  initialComments: DiscussionEntry[];
  me: string | null;
  /** 用户名 → 头像地址；缺失的走 Avatar 的首字母兜底（新发的评论就是这种情况） */
  avatars?: Record<string, NameCard>;
  simulatedAuthors?: string[];
  localPreview?: boolean;
  previewTimes?: Record<string, string>;
}) {
  const [comments, setComments] = useState<DiscussionEntry[]>(initialComments);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const t = useTranslations('Comment');
  const tErr = useTranslations('Errors');
  const allSimulated = comments.length > 0 && comments.every((c) => c.sample || simulatedAuthors.includes(c.authorName));
  // 纯本机预览中，预置评论使用相同的版式。混入用户投稿时仍逐条标明来源。
  const previewOnly = localPreview && allSimulated;
  const format = useFormatter();
  // 同一页的日期可能随时间推移被取整成相同的相对时间。只对重复项显示月日。
  const labels = localPreview ? comments.map(c =>
    format.relativeTime(new Date(previewTimes?.[c.documentId] ?? c.createdAt), { style: 'short' })
  ) : [];
  const repeated = new Set(labels.filter((label, index) => labels.indexOf(label) !== index));

  const submit = () => {
    const value = text.trim();
    if (!value) return;
    setError(null);
    startTransition(async () => {
      const result = await postComment(blockId, value);
      if (result.ok && result.comment) {
        setComments((prev) => [...prev, result.comment!]);
        setText('');
      } else {
        setError(result.error ?? tErr('publishFailedShort'));
      }
    });
  };

  const remove = (documentId: string) => {
    setComments((prev) => prev.filter((c) => c.documentId !== documentId));
    startTransition(async () => {
      const result = await deleteComment(documentId, blockId);
      if (!result.ok) {
        setError(result.error ?? tErr('deleteFailedShort'));
        // 失败回滚：从最初列表里找回（简化处理，重新拉取更稳妥但成本更高，评论量小可接受）
        setComments((prev) => (prev.some((c) => c.documentId === documentId) ? prev : initialComments));
      }
    });
  };

  return (
    <section id="comments" className="scroll-mt-28 md:scroll-mt-20">
      <h2 className="bw-sep">
        {t('heading')} · {comments.length}
        {allSimulated && !localPreview && <span className="ml-2 text-base-content/70">{t('simulated')}</span>}
      </h2>

      {comments.length > 0 && (
        <ul className="mb-4 space-y-3">
          {comments.map((c, index) => (
            <li key={c.documentId} id={`comment-${c.documentId}`} className="group flex scroll-mt-36 md:scroll-mt-24 items-start justify-between gap-2 rounded-lg border border-base-300/60 bg-base-100 px-3 py-3">
              <Avatar username={c.authorName} avatarUrl={avatars[c.authorName]?.avatarUrl} size={28} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="mb-1 flex flex-wrap items-baseline gap-x-2 text-sm">
                  <Link href={`/user/${c.authorName}`} className="font-medium text-base-content hover:text-primary">
                    {nameFromCards(c.authorName, avatars)}
                  </Link>
                  <a href={`#comment-${c.documentId}`} className="text-xs bw-muted hover:underline">
                    <TimeAgo date={previewTimes?.[c.documentId] ?? c.createdAt} showDate={repeated.has(labels[index])} />
                  </a>
                  {!previewOnly && (c.sample ? (
                    <span className="text-xs bw-muted">{t('discussionSample')}</span>
                  ) : !allSimulated && simulatedAuthors.includes(c.authorName) && (
                    <span className="text-xs text-base-content/70">{t('simulated')}</span>
                  ))}
                </p>
                <div className="text-[15px] leading-7 text-base-content/90 [overflow-wrap:anywhere]">
                  <CommentBody body={c.body} />
                </div>
              </div>
              <span className="flex shrink-0 items-center gap-1">
                {!c.sample && me && me !== c.authorName && <ReportButton type="comment" id={c.documentId} />}
                {!c.sample && me === c.authorName && (
                  <button
                    type="button"
                    onClick={() => remove(c.documentId)}
                    title={t('deleteCommentTitle')}
                    className="shrink-0 rounded-full px-1.5 py-0.5 text-xs text-base-content/40 hover:bg-base-200 hover:text-base-content"
                  >
                    ✕
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {me ? (
        <div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('placeholder')}
            rows={2}
            className="bw-textarea"
          />
          {error && <p className="mt-1 text-xs text-error">{error}</p>}
          <button
            type="button"
            onClick={submit}
            disabled={isPending || !text.trim()}
            className="bw-btn mt-2"
          >
            {isPending ? t('posting') : t('post')}
          </button>
        </div>
      ) : (
        <p className="text-xs bw-muted">
          <Link href="/login" className="text-base-content underline">{t('login')}</Link> {t('loginHint')}
        </p>
      )}
    </section>
  );
}
