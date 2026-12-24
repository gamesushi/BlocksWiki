'use client';

import Link from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/avatar';
import { BlockCover } from '@/components/block-cover';
import { ConnectButton } from '@/components/connect-button';
import { ReactionBar } from '@/components/reaction-bar';
import { TimeAgo } from '@/components/time-ago';
import { sourceHost } from '@/lib/markdown';
import type { FeedItem } from '@/lib/feed-item';
import type { MyChannel } from '@/components/block-card';
import { nameFromCards, type NameCard } from '@/lib/display-name';

/**
 * 信息流卡片 —— 三档流共用。
 *
 * 结构自上而下：动作行（谁把它连进了哪，「最新」档没有这行）→ 题图 →
 * 作者/时间 → 标签 → 互动条。内容可能是 Block，也可能是频道块（频道→频道边），
 * 后者没有题图与互动，退化成一张频道卡。
 */
export function FeedCard({
  item,
  myChannels,
  canConnect,
  canReact,
  liked,
  saved,
  avatars,
}: {
  item: FeedItem;
  myChannels: MyChannel[];
  canConnect: boolean;
  canReact: boolean;
  liked: boolean;
  saved: boolean;
  avatars: Record<string, NameCard>;
}) {
  const t = useTranslations('Common');
  const tf = useTranslations('Feed');
  const { block, channel, actorName, targetChannel } = item;

  const srcHost = block?.sourceUrl ? sourceHost(block.sourceUrl) : null;
  const authorName = block?.creatorName ?? channel?.ownerName ?? null;

  return (
    <li className="group flex flex-col">
      {/* 动作行：X 把它连进了 Y */}
      {actorName && (
        <p className="mb-1.5 flex min-w-0 items-center gap-1.5 text-[11px] leading-relaxed text-base-content/45">
          <Avatar username={actorName} avatarUrl={avatars[actorName]?.avatarUrl} size={16} />
          <Link href={`/user/${actorName}`} className="font-medium hover:text-primary">
            {nameFromCards(actorName, avatars)}
          </Link>
          {/*
            卡片本身就是"连结的内容"，所以动作行不再重复内容名，直接说"连结到 <频道>"。
            没有目标频道时（理论上不该有）退化成裸动作词。
          */}
          <span className="truncate">
            {targetChannel ? (
              <>
                {tf('connectedTo')}{' '}
                <Link href={`/channel/${targetChannel.slug}`} className="hover:text-primary">
                  {targetChannel.title}
                </Link>
              </>
            ) : channel ? (
              tf('connectedChannel')
            ) : (
              tf('connected')
            )}
          </span>
        </p>
      )}

      {/* 内容主体 */}
      {block ? (
        <Link
          href={`/block/${block.documentId}`}
          className="card card-compact aspect-square overflow-hidden border border-base-300 bg-base-100 shadow-sm transition-all duration-250 ease-out hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg"
        >
          <span className="block h-0.5 w-full bg-gradient-to-r from-primary/60 via-primary to-primary/40 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
          <BlockCover
            block={block}
            className="h-[calc(100%-3px)] w-full transition-transform duration-300 group-hover:scale-[1.02]"
          />
        </Link>
      ) : channel ? (
        <Link
          href={`/channel/${channel.slug}`}
          className="card card-compact flex aspect-square flex-col justify-between overflow-hidden border border-base-300 bg-base-200/60 p-4 shadow-sm transition-all duration-250 ease-out hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg"
        >
          <span className="bw-sep">Channel</span>
          <span className="line-clamp-3 text-base font-medium leading-snug">{channel.title}</span>
          <span className="text-[11px] text-base-content/45">
            {channel.ownerName} · {channel.connectionCount ?? 0} blocks
          </span>
        </Link>
      ) : null}

      {/* 元信息 */}
      <div className="mt-2 flex min-w-0 items-center gap-1.5 px-0.5 text-[11px] leading-relaxed text-base-content/45">
        {authorName && !actorName && (
          <Avatar username={authorName} avatarUrl={avatars[authorName]?.avatarUrl} size={16} />
        )}
        <span className="min-w-0 flex-1 truncate">
          {authorName && !actorName && (
            <>
              <Link href={`/user/${authorName}`} className="font-medium hover:text-primary">
                {nameFromCards(authorName, avatars)}
              </Link>{' '}
              <span className="text-base-content/30">·</span>{' '}
            </>
          )}
          <TimeAgo date={item.at} />
          {block && (
            <>
              {' '}
              <span className="text-base-content/30">·</span> {block.connectionCount} {t('references')}
            </>
          )}
          {srcHost && (
            <>
              {' '}
              <span className="text-base-content/30">·</span>{' '}
              <a
                href={block?.sourceUrl ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-primary"
              >
                ↗ {srcHost}
              </a>
            </>
          )}
        </span>
      </div>

      {/* 标签 */}
      {block?.tags && block.tags.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1 px-0.5">
          {block.tags.slice(0, 3).map((tag) => (
            <Link
              key={tag.documentId}
              href={`/tag/${tag.slug}`}
              className="rounded-full bg-base-200 px-1.5 py-0.5 text-[10px] text-base-content/55 transition-colors hover:bg-primary/15 hover:text-primary"
            >
              #{tag.name}
            </Link>
          ))}
        </div>
      )}

      {/* 互动条（只有 Block 有互动；频道块没有点赞语义） */}
      {block && (
        <div className="mt-1.5 flex items-center justify-between gap-2 px-0.5">
          <ReactionBar
            blockId={block.documentId}
            initialLikeCount={block.likeCount ?? 0}
            initialSaveCount={block.saveCount ?? 0}
            initialLiked={liked}
            initialSaved={saved}
            canReact={canReact}
          />
          <span className="flex items-center gap-2">
            {block.commentCount > 0 && (
              <span className="text-[11px] text-base-content/45">
                {block.commentCount} {t('comments')}
              </span>
            )}
            {canConnect && <ConnectButton blockId={block.documentId} myChannels={myChannels} />}
          </span>
        </div>
      )}
    </li>
  );
}
