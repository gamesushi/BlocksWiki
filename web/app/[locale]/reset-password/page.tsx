'use client';

import { Suspense, useActionState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from '@/i18n/navigation';
import { resetPassword, type PasswordActionState } from '@/app/actions/auth';

/** 重置密码：邮件链接带 ?code=…，成功后直接建立会话跳首页 */
function ResetForm() {
  const t = useTranslations('Form');
  const tn = useTranslations('Nav');
  const code = useSearchParams().get('code') ?? '';
  const [state, action, pending] = useActionState<PasswordActionState, FormData>(resetPassword, null);

  const inputCls =
    'w-full rounded-full border border-base-300 bg-base-100 px-4 py-2.5 text-sm text-base-content outline-none transition focus:border-primary focus:shadow-sm';

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="mb-1 text-xl font-medium tracking-tight">{t('resetTitle')}</h1>
      <p className="mb-8 text-sm bw-muted">{t('resetHint')}</p>

      {code ? (
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="code" value={code} />
          <input
            name="password"
            type="password"
            placeholder={t('newPassword')}
            autoComplete="new-password"
            className={inputCls}
          />
          <input
            name="passwordConfirmation"
            type="password"
            placeholder={t('confirmPassword')}
            autoComplete="new-password"
            className={inputCls}
          />
          <button
            type="submit"
            disabled={pending}
            className="mt-2 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-content shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-40"
          >
            {pending ? t('saving') : t('resetSubmit')}
          </button>
        </form>
      ) : (
        // 直接访问 /reset-password（没有 code）时给出明确指引，而不是一个点了没反应的表单
        <p className="rounded-lg border border-base-300 px-4 py-3 text-sm bw-muted">
          {t('resetNoCode')}
        </p>
      )}

      <p className="mt-3 min-h-5 text-sm text-error">{state?.error}</p>

      <Link href="/login" className="mt-4 text-sm bw-muted hover:text-base-content">
        ← {tn('login')}
      </Link>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}
