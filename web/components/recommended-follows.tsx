import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { FollowButton } from '@/components/follow-button';
import type { RecommendationUser, RecommendationChannel } from '@/lib/types';

/**
 * 为你推荐：基于关注图的共同关注 / 二度关系。
 * 服务端组件，直接复用 FollowButton（client）。推荐列表已排除已关注对象。
 */
export async function RecommendedFollows({
  users,
  channels,
}: {
  users: RecommendationUser[];
  channels: RecommendationChannel[];
}) {
  const t = await getTranslations('Recommend');
  if (users.length === 0 && channels.length === 0) return null;

  return (
    <section className="mb-12">
      <h2 className="mb-4 bw-sep">{t('title')}</h2>

      {users.length > 0 && (
        <div className="mb-6">
          <h3 className="mb-2 text-xs font-medium uppercase tracking-widest text-base-content/40">
            {t('usersTitle')}
          </h3>
          <ul className="flex flex-col gap-2">
            {users.map((u) => (
              <li
                key={u.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-base-300/60 bg-base-100 px-3 py-2"
              >
                <div className="min-w-0">
                  <Link
                    href={`/user/${u.username}`}
                    className="text-sm font-medium text-base-content hover:text-primary"
                  >
                    {u.username}
                  </Link>
                  {u.mutualScore > 0 && (
                    <p className="text-[11px] bw-muted">{t('mutual', { count: u.mutualScore })}</p>
                  )}
                </div>
                <FollowButton kind="user" username={u.username} initialFollowing={false} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {channels.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-widest text-base-content/40">
            {t('channelsTitle')}
          </h3>
          <ul className="flex flex-col gap-2">
            {channels.map((ch) => (
              <li
                key={ch.documentId}
                className="flex items-center justify-between gap-3 rounded-lg border border-base-300/60 bg-base-100 px-3 py-2"
              >
                <div className="min-w-0">
                  <Link
                    href={`/channel/${ch.slug}`}
                    className="text-sm font-medium text-base-content hover:text-primary"
                  >
                    {ch.title}
                  </Link>
                  <p className="text-[11px] bw-muted">
                    {ch.ownerName}
                    {ch.overlap > 0 ? ` · ${t('mutual', { count: ch.overlap })}` : ''}
                  </p>
                </div>
                <FollowButton
                  kind="channel"
                  channelId={ch.documentId}
                  slug={ch.slug}
                  initialFollowing={false}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
