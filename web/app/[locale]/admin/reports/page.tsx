/**
 * 审核队列页（仅管理员）。非管理员看不到入口也进不来。
 */
import Link from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession } from '@/app/actions/auth';
import { ModerationQueue } from '@/components/moderation-queue';

export const dynamic = 'force-dynamic';

export default async function AdminReportsPage() {
  const t = await getTranslations('Moderation');
  const tc = await getTranslations('Common');
  const tn = await getTranslations('Nav');
  const session = await getSession();

  if (!session) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16 text-center">
        <p className="text-sm bw-muted">
          <Link href="/login" className="text-base-content underline">{tn('login')}</Link> {t('loginRequired')}
        </p>
      </main>
    );
  }
  if (!session.me.isAdmin) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16 text-center">
        <p className="text-sm bw-muted">{t('adminOnly')}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="mb-8 flex items-baseline gap-4">
        <h1 className="text-lg font-medium tracking-tight">{t('title')}</h1>
        <Link href="/" className="text-sm bw-muted hover:text-base-content">{tc('backHome')}</Link>
      </header>
      <ModerationQueue />
    </main>
  );
}
