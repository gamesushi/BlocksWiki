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
        <Link href={`/block/${block.documentId}`} className="bw-card bw-card-hover block">
          <div className="bw-thumb aspect-square">
            <BlockCover block={block} className="h-full w-full" />
          </div>
        </Link>
      ) : channel ? (
        <Link href={`/channel/${channel.slug}`} className="bw-card bw-card-hover block">
          {/* 频道卡：Are.na 惯例用绿色描边区分频道与内容 */}
          <div className="bw-thumb flex aspect-square flex-col items-center justify-center gap-1 border border-secondary/60 p-4 text-center text-secondary">
            <span className="bw-title line-clamp-3 text-base leading-snug">{channel.title}</span>
            <span className="bw-meta text-[11px] opacity-80">
              {channel.ownerName} · {channel.connectionCount ?? 0} blocks
            </span>
          </div>
        </Link>
      ) : null}

      {/* 元信息 */}
      <div className="bw-meta mt-2 flex min-w-0 items-center gap-1.5 px-1.5 text-[11px] leading-relaxed text-base-content/45">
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
        <div className="mt-1.5 flex flex-wrap gap-1 px-1.5">
          {block.tags.slice(0, 3).map((tag) => (
            <Link
              key={tag.documentId}
              href={`/tag/${tag.slug}`}
              className="bw-tag transition-opacity hover:opacity-80"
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
