'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import Link from '@/i18n/navigation';
import { requestPasswordReset, type PasswordActionState } from '@/app/actions/auth';

/**
 * 忘记密码：填邮箱、发重置邮件。
 * 成功提示刻意不区分"邮箱存在与否" —— 区分了就是给人做邮箱枚举器（见 action 里的说明）。
 */
export default function ForgotPasswordPage() {
  const t = useTranslations('Form');
  const tn = useTranslations('Nav');
  const [state, action, pending] = useActionState<PasswordActionState, FormData>(
    requestPasswordReset,
    null
  );

  const inputCls =
    'w-full rounded-full border border-base-300 bg-base-100 px-4 py-2.5 text-sm text-base-content outline-none transition focus:border-primary focus:shadow-sm';

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="mb-1 text-xl font-medium tracking-tight">{t('forgotTitle')}</h1>
      <p className="mb-8 text-sm bw-muted">{t('forgotHint')}</p>

      {state?.ok ? (
        <p className="rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-base-content/80">
          {t('forgotSent')}
        </p>
      ) : (
        <form action={action} className="flex flex-col gap-3">
          <input
            name="email"
            type="email"
            placeholder={t('email')}
            autoComplete="email"
            className={inputCls}
          />
          <button
            type="submit"
            disabled={pending}
            className="mt-2 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-content shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-40"
          >
            {pending ? t('sending') : t('sendResetLink')}
          </button>
        </form>
      )}

      <p className="mt-3 min-h-5 text-sm text-error">{state?.error}</p>

      <Link href="/login" className="mt-4 text-sm bw-muted hover:text-base-content">
        ← {tn('login')}
      </Link>
    </main>
  );
}
