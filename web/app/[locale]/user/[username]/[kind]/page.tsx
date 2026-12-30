/**
 * 关注 / 粉丝列表页：/user/<name>/followers 与 /user/<name>/following。
 * 公开可读 —— 个人页本来就公开，把上面的数字做成可点的列表不引入新的暴露面。
 */
import type { Metadata } from 'next';
import Link, { getPathname } from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { getSession } from '@/app/actions/auth';
import { getFollowList, getPublicProfile } from '@/app/actions/profile';
import { Avatar } from '@/components/avatar';
import { FollowButton } from '@/components/follow-button';
import { displayNameOf } from '@/lib/display-name';

export const dynamic = 'force-dynamic';

type Kind = 'followers' | 'following';
const isKind = (v: string): v is Kind => v === 'followers' || v === 'following';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; username: string; kind: string }>;
}): Promise<Metadata> {
  const { username, kind } = await params;
  const languages: Record<string, string> = {};
  for (const loc of routing.locales) {
    languages[loc] = getPathname({ href: `/user/${username}/${kind}`, locale: loc });
  }
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
    alternates: { languages },
  };
}

export default async function FollowListPage({
  params,
}: {
  params: Promise<{ username: string; kind: string }>;
}) {
  const { username, kind } = await params;
  if (!isKind(kind)) notFound();

  const t = await getTranslations('Follow');
  const tc = await getTranslations('Common');

  const [list, profile, session] = await Promise.all([
    getFollowList(username, kind),
    getPublicProfile(username),
    getSession(),
  ]);
  if (!profile) notFound();

  const me = session?.me;
  const following = new Set(session?.following ?? []);
  const blocked = new Set(session?.blockedNames ?? []);

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="mb-8">
        <Link href={`/user/${username}`} className="text-sm bw-muted hover:text-base-content">
          ← {displayNameOf(username, profile.displayName)}
        </Link>
        <div className="mt-3 flex gap-5 border-b border-base-300/60">
          {(['followers', 'following'] as const).map((k) => (
            <Link
              key={k}
              href={`/user/${username}/${k}`}
              className={`pb-2 text-sm font-medium transition-colors ${
                kind === k
                  ? 'border-b-2 border-primary text-base-content'
                  : 'text-base-content/50 hover:text-base-content'
              }`}
            >
              {k === 'followers' ? t('followers') : t('listFollowing')}
            </Link>
          ))}
          <span className="pb-2 text-sm text-base-content/35 tabular-nums">{list.total}</span>
        </div>
      </header>

      {list.users.length === 0 ? (
        <p className="text-sm bw-muted">
          {kind === 'followers' ? t('noFollowers') : t('noFollowing')}
        </p>
      ) : (
        <ul className="space-y-2">
          {list.users.map((u) => (
            <li
              key={u.username}
              className="flex items-center gap-3 rounded-lg border border-base-300/60 px-3 py-2.5"
            >
              <Avatar username={u.username} avatarUrl={u.avatarUrl} size={36} />
              <div className="min-w-0 flex-1">
                <Link href={`/user/${u.username}`} className="text-sm font-medium hover:text-primary">
                  {displayNameOf(u.username, u.displayName)}
                </Link>
                {/* 昵称存在时把 @用户名 显示在次要位置，保证还能认出是谁 */}
                {u.displayName?.trim() && (
                  <span className="ml-1.5 text-xs text-base-content/40">@{u.username}</span>
                )}
                {u.bio && (
                  <p className="truncate text-xs text-base-content/55">{u.bio}</p>
                )}
              </div>
              {/* 自己和已屏蔽的人不显示关注按钮 */}
              {me && me.username !== u.username && !blocked.has(u.username) && (
                <FollowButton
                  kind="user"
                  username={u.username}
                  initialFollowing={following.has(u.username)}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {list.hasMore && (
        <p className="mt-4 text-xs bw-muted">{tc('loadMore')}…</p>
      )}
    </main>
  );
}
