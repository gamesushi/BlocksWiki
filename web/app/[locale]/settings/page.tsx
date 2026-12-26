/**
 * 个人设置：头像与简介。未登录跳登录页。
 */
import type { Metadata } from 'next';
import Link, { getPathname } from '@/i18n/navigation';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { getMyProfile } from '@/app/actions/profile';
import { ProfileForm } from '@/components/profile-form';
import { ChangePasswordForm } from '@/components/change-password-form';
import { BlockedUsersList } from '@/components/blocked-users-list';
import { EmailForm, NotificationPrefsForm, DeleteAccountForm } from '@/components/account-forms';
import { NOTIFICATION_TYPES } from '@/lib/notification-types';
import { getMyBlockedUsers } from '@/app/actions/user-blocks';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const languages: Record<string, string> = {};
  for (const loc of routing.locales) {
    languages[loc] = getPathname({ href: '/settings', locale: loc });
  }
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
    alternates: { languages },
  };
}

export default async function SettingsPage() {
  const profile = await getMyProfile();
  if (!profile) redirect('/login');
  const blockedUsers = await getMyBlockedUsers();

  const t = await getTranslations('Profile');
  const tc = await getTranslations('Common');
  const tf = await getTranslations('Form');
  const tb = await getTranslations('Block2');
  const ta = await getTranslations('Account');
  const tn = await getTranslations('NotificationTypes');

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="mb-8 flex items-baseline gap-4">
        <h1 className="text-lg font-medium tracking-tight">{t('title')}</h1>
        <Link href={`/user/${profile.username}`} className="text-sm bw-muted hover:text-base-content">
          {t('viewProfile')}
        </Link>
        <Link href="/" className="text-sm bw-muted hover:text-base-content">
          {tc('backHome')}
        </Link>
      </header>

      <ProfileForm
        username={profile.username}
        initialAvatarUrl={profile.avatarUrl}
        initialBio={profile.bio}
        initialDisplayName={profile.displayName}
      />

      <section className="mt-12 max-w-lg border-t border-base-300/60 pt-8">
        <h2 className="mb-3 bw-sep">{ta('email')}</h2>
        <EmailForm initialEmail={profile.email} confirmed={profile.confirmed} />
      </section>

      <section className="mt-12 max-w-lg border-t border-base-300/60 pt-8">
        <h2 className="mb-3 bw-sep">{ta('notificationPrefs')}</h2>
        <NotificationPrefsForm
          types={NOTIFICATION_TYPES.map((k) => ({ key: k, label: tn(k) }))}
          initialPrefs={profile.notificationPrefs}
        />
      </section>

      <section className="mt-12 max-w-lg border-t border-base-300/60 pt-8">
        <h2 className="mb-3 bw-sep">{tf('changePassword')}</h2>
        <ChangePasswordForm />
      </section>

      <section className="mt-12 max-w-lg border-t border-base-300/60 pt-8">
        <h2 className="mb-3 bw-sep">{tb('blockedList')}</h2>
        <BlockedUsersList initialNames={blockedUsers} />
      </section>

      {/* 危险区放最后：不可逆的操作不该和日常设置混在一起 */}
      <section className="mt-12 max-w-lg border-t border-error/30 pt-8">
        <h2 className="mb-3 bw-sep text-error/70">{ta('dangerZone')}</h2>
        <DeleteAccountForm username={profile.username} />
      </section>
    </main>
  );
}
