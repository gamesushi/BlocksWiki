/**
 * 用户主页：头像 / 简介 / 关注数 + 三档内容（发布的 Block、赞过、收藏）。
 * 「赞过」「收藏」只在本人主页出现 —— 后端只提供 /reactions/my-list（我的清单），
 * 别人的点赞记录不对外开放。
 *
 * 查询走反规范化平面字段 creatorName / ownerName ——
 * users-permissions 禁止对 user 关系做 filters，平面字段再次立功。
 * private 频道由后端 channel.find 覆盖自动过滤（属主本人可见）。
 */
import type { Metadata } from 'next';
import Link, { getPathname } from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { getSession } from '@/app/actions/auth';
import { getPublicProfile, loadUserBlocksPage } from '@/app/actions/profile';
import { getMyReactedBlocks, loadMyLikedPage, loadMySavedPage } from '@/app/actions/reactions';
import { strapiFetch, type StrapiResponse } from '@/lib/strapi';
import { Avatar } from '@/components/avatar';
import { FollowButton } from '@/components/follow-button';
import { MessageUserButton } from '@/components/message-user-button';
import { PaginatedBlocks } from '@/components/paginated-blocks';
import { ReportButton } from '@/components/report-button';
import { BlockUserButton } from '@/components/block-user-button';
import { displayNameOf } from '@/lib/display-name';
import type { Channel } from '@/lib/types';

export const dynamic = 'force-dynamic';

type ProfileTab = 'blocks' | 'liked' | 'saved';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  const languages: Record<string, string> = {};
  for (const loc of routing.locales) {
    languages[loc] = getPathname({ href: `/user/${username}`, locale: loc });
  }
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
    alternates: { languages },
  };
}

export default async function UserPage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [{ username }, { tab: rawTab }, session] = await Promise.all([
    params,
    searchParams,
    getSession(),
  ]);
  const t = await getTranslations('Common');
  const tp = await getTranslations('Profile');
  const tfl = await getTranslations('Follow');

  const me = session?.me;
  const isSelf = me?.username === username;
  const rawTabValue = Array.isArray(rawTab) ? rawTab[0] : rawTab;
  const tab: ProfileTab =
    isSelf && (rawTabValue === 'liked' || rawTabValue === 'saved') ? rawTabValue : 'blocks';

  const channelsQs = new URLSearchParams({
    'filters[ownerName][$eq]': username,
    'sort[0]': 'createdAt:desc',
    'pagination[pageSize]': '50',
    'fields[0]': 'title',
    'fields[1]': 'slug',
    'fields[2]': 'visibility',
  });

  const [blocksPage, channelsRes, profile, reacted] = await Promise.all([
    loadUserBlocksPage(username, 1),
    strapiFetch<StrapiResponse<Channel[]>>(`/channels?${channelsQs}`),
    getPublicProfile(username),
    tab === 'blocks'
      ? Promise.resolve(null)
      : getMyReactedBlocks(tab === 'liked' ? 'like' : 'save', 1),
  ]);
  const blocks = blocksPage.blocks;
  const channels = channelsRes.data;

  if (blocks.length === 0 && channels.length === 0 && !profile) notFound();

  const iFollow = !!session?.following.includes(username);
  const isBlocked = !!session?.blockedNames.includes(username);
  const myChannels = session?.channels ?? [];

  const tabs: { key: ProfileTab; label: string; href: string }[] = [
    { key: 'blocks', label: tp('tabBlocks'), href: `/user/${username}` },
    ...(isSelf
      ? [
          { key: 'liked' as const, label: tp('tabLiked'), href: `/user/${username}?tab=liked` },
          { key: 'saved' as const, label: tp('tabSaved'), href: `/user/${username}?tab=saved` },
        ]
      : []),
  ];

  const gridClassName = 'grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 lg:gap-6';

  return (
    <main className="px-6 py-10">
      <header className="mb-10">
        <Link href="/" className="text-sm bw-muted hover:text-base-content">
          {t('backHome')}
        </Link>

        <div className="mt-4 flex items-start gap-4">
          <Avatar username={username} avatarUrl={profile?.avatarUrl} size={64} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-medium tracking-tight">
                {displayNameOf(username, profile?.displayName)}
              </h1>
              {/* 昵称存在时把 @用户名 显示出来 —— 它才是唯一标识与链接依据 */}
              {profile?.displayName?.trim() && (
                <span className="text-sm text-base-content/40">@{username}</span>
              )}
              {isSelf && (
                <Link href="/settings" className="btn btn-outline btn-xs">
                  {tp('editProfile')}
                </Link>
              )}
              {me && !isSelf && profile?.id !== null && (
                <>
                  {/* 已屏蔽的人不显示关注/私信 —— 后端会拒，摆在这儿只会让人点了才知道 */}
                  {!isBlocked && (
                    <>
                      <FollowButton kind="user" username={username} initialFollowing={iFollow} />
                      <MessageUserButton username={username} />
                    </>
                  )}
                  {profile && <ReportButton type="user" id={String(profile.id)} />}
                  <BlockUserButton username={username} initialBlocked={isBlocked} />
                </>
              )}
            </div>
            {profile?.bio && (
              <p className="mt-2 max-w-xl whitespace-pre-line text-sm leading-relaxed text-base-content/70">
                {profile.bio}
              </p>
            )}
            <p className="mt-2 flex flex-wrap items-center gap-x-3 text-sm bw-muted">
              <span>{channels.length} channels</span>
              <Link href={`/user/${username}/followers`} className="hover:text-base-content">
                {profile?.followerCount ?? 0} {t('followers')}
              </Link>
              <Link href={`/user/${username}/following`} className="hover:text-base-content">
                {tfl('listFollowing')}
              </Link>
            </p>
          </div>
        </div>
      </header>

      {channels.length > 0 && (
        <section className="mb-10 flex flex-wrap items-center gap-2">
          <span className="bw-sep mr-1">Channels</span>
          {channels.map((ch) => (
            <Link key={ch.documentId} href={`/channel/${ch.slug}`} className="bw-badge">
              {ch.title}
              {ch.visibility === 'private' && <span className="text-base-content/30">🔒</span>}
            </Link>
          ))}
        </section>
      )}

      {tabs.length > 1 && (
        <div className="mb-6 flex gap-5 border-b border-base-300/60">
          {tabs.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              scroll={false}
              className={`pb-2 text-sm font-medium transition-colors ${
                tab === item.key
                  ? 'border-b-2 border-primary text-base-content'
                  : 'text-base-content/50 hover:text-base-content'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}

      {tab === 'blocks' ? (
        blocks.length === 0 ? (
          <p className="text-sm bw-muted">{tp('noBlocks')}</p>
        ) : (
          <PaginatedBlocks
            initialBlocks={blocks}
            initialHasMore={blocksPage.hasMore}
            myChannels={myChannels}
            showConnect={!!me}
            loadMore={loadUserBlocksPage.bind(null, username)}
            gridClassName={gridClassName}
          />
        )
      ) : reacted && reacted.blocks.length > 0 ? (
        <PaginatedBlocks
          initialBlocks={reacted.blocks}
          initialHasMore={reacted.hasMore}
          myChannels={myChannels}
          showConnect={!!me}
          loadMore={tab === 'liked' ? loadMyLikedPage : loadMySavedPage}
          gridClassName={gridClassName}
        />
      ) : (
        <p className="text-sm bw-muted">{tab === 'liked' ? tp('noLiked') : tp('noSaved')}</p>
      )}
    </main>
  );
}
